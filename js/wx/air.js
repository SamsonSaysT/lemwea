/* Air quality: AirNow ground monitors (via the Cloudflare worker) first, CAMS model second.
   The model's own us_aqi uses a 24h particulate mean, so a smoke spike reads “Moderate”
   while the sky is orange. We compute EPA NowCast + 2024 breakpoints here instead. */
import { fetchJSON } from '../util.js';
import { state } from '../state.js';

export const AIRNOW_PROXY = 'https://lemons-air.hivemindtony.workers.dev';

const EPA_BP = {
  pm25: [[0,9.0,0,50],[9.1,35.4,51,100],[35.5,55.4,101,150],[55.5,125.4,151,200],[125.5,225.4,201,300],[225.5,325.4,301,500]],
  pm10: [[0,54,0,50],[55,154,51,100],[155,254,101,150],[255,354,151,200],[355,424,201,300],[425,604,301,500]],
  o3:   [[0,54,0,50],[55,70,51,100],[71,85,101,150],[86,105,151,200],[106,200,201,300]],
  no2:  [[0,53,0,50],[54,100,51,100],[101,360,101,150],[361,649,151,200]],
  so2:  [[0,35,0,50],[36,75,51,100],[76,185,101,150],[186,304,151,200]],
  co:   [[0,4.4,0,50],[4.5,9.4,51,100],[9.5,12.4,101,150],[12.5,15.4,151,200]]
};
function epaSubIndex(kind, conc){
  if(conc == null || !isFinite(conc) || conc < 0) return null;
  for(const [bl, bh, il, ih] of EPA_BP[kind]) if(conc <= bh) return Math.round((ih - il) / (bh - bl) * (Math.max(conc, bl) - bl) + il);
  return 500;
}
/* EPA NowCast: vals[0] = most recent hour, up to 12 hours back */
function nowCast(vals){
  const c = vals.slice(0, 12), valid = c.filter(v => v != null && isFinite(v));
  if(!valid.length) return null;
  if(c.slice(0, 3).filter(v => v != null && isFinite(v)).length < 2) return valid[0];
  const w = Math.max(Math.min(...valid) / Math.max(...valid) || 0, .5);
  let num = 0, den = 0;
  c.forEach((v, i) => { if(v != null && isFinite(v)){ const wi = w ** i; num += wi * v; den += wi; } });
  return den ? num / den : valid[0];
}
function usAqiAt(h, idx){
  const back = name => { const out = []; for(let i = 0; i < 12; i++) out.push(h[name]?.[idx - i] ?? null); return out; };
  const conv = (name, k) => (h[name]?.[idx] ?? null) != null ? h[name][idx] / k : null;
  const parts = {
    'PM2.5': epaSubIndex('pm25', nowCast(back('pm2_5'))),
    'PM10':  epaSubIndex('pm10', nowCast(back('pm10'))),
    'Ozone': epaSubIndex('o3', conv('ozone', 1.96)),
    'NO2':   epaSubIndex('no2', conv('nitrogen_dioxide', 1.88)),
    'SO2':   epaSubIndex('so2', conv('sulphur_dioxide', 2.62)),
    'CO':    epaSubIndex('co', conv('carbon_monoxide', 1145))
  };
  let aqi = null, dominant = null;
  for(const [name, v] of Object.entries(parts)) if(v != null && (aqi == null || v > aqi)){ aqi = v; dominant = name; }
  return { aqi, dominant };
}
/* airnow.gov's headline = your NEAREST reporting area, worst pollutant within it. */
export function normalizeAirnow(list, lat, lon){
  if(!Array.isArray(list) || !list.length) return null;
  const groups = new Map();
  for(const row of list){
    if(typeof row?.AQI !== 'number' || row.AQI < 0) continue;
    const key = row.Latitude != null && row.Longitude != null ? row.Latitude + '|' + row.Longitude : (row.ReportingArea || 'x');
    if(!groups.has(key)) groups.set(key, { lat: row.Latitude, lon: row.Longitude, rows: [] });
    groups.get(key).rows.push(row);
  }
  if(!groups.size) return null;
  let best = null, bestD = Infinity;
  for(const g of groups.values()){
    const d = isFinite(g.lat) && isFinite(g.lon) ? (g.lat - lat) ** 2 + (g.lon - lon) ** 2 : Infinity;
    if(d < bestD || !best){ bestD = d; best = g; }
  }
  let aqi = null, dominant = null;
  const byName = new Map();
  for(const row of best.rows){
    const name = row.ParameterName === 'O3' ? 'Ozone' : (row.ParameterName || '?');
    if(!byName.has(name) || row.AQI > byName.get(name)) byName.set(name, row.AQI);
    if(aqi == null || row.AQI > aqi){ aqi = row.AQI; dominant = name; }
  }
  const r0 = best.rows[0];
  let obsLabel = null;
  if(r0 && typeof r0.HourObserved === 'number'){
    const h = r0.HourObserved;
    obsLabel = (h % 12 === 0 ? 12 : h % 12) + (h < 12 ? ' AM' : ' PM') + (r0.LocalTimeZone ? ' ' + r0.LocalTimeZone : '');
  }
  const pollutants = [...byName.entries()].map(([name, v]) => ({ name, aqi: v })).sort((x, y) => y.aqi - x.aqi);
  return aqi == null ? null : { aqi, dominant, pollutants, obsLabel };
}
export const smokeAlertActive = () => (state.alerts || []).some(a => /air quality|smoke|particulate/i.test(a.event || ''));

async function fetchAirModel(lat, lon){
  const fields = ['pm2_5','pm10','ozone','nitrogen_dioxide','sulphur_dioxide','carbon_monoxide','alder_pollen','birch_pollen','grass_pollen','mugwort_pollen','olive_pollen','ragweed_pollen'];
  try{
    const d = await fetchJSON(`https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lon}&hourly=${fields.join(',')}&timezone=auto&timeformat=unixtime&past_days=1&forecast_days=5`, {}, 12000);
    const h = d.hourly || {};
    const times = (h.time || []).map(t => Math.round(t / 3600));
    const nowH = Math.floor(Date.now() / 3600000);
    let idx = times.findIndex(t => t >= nowH);
    if(idx < 0) idx = Math.max(0, times.length - 1);
    const get = name => h[name]?.[idx] ?? null;
    const pollen = [['Grass', get('grass_pollen')], ['Ragweed', get('ragweed_pollen')], ['Birch', get('birch_pollen')],
      ['Alder', get('alder_pollen')], ['Mugwort', get('mugwort_pollen')], ['Olive', get('olive_pollen')]]
      .filter(x => x[1] != null).sort((a, b) => b[1] - a[1]);
    const now = usAqiAt(h, idx);
    const hourly = times.slice(idx, idx + 24).map((t, i) => ({ epochH: t, aqi: usAqiAt(h, idx + i).aqi, pm25: h.pm2_5?.[idx + i] ?? null }));
    return { ok: true, aqi: now.aqi, dominant: now.dominant, pm25: get('pm2_5'), pm10: get('pm10'), ozone: get('ozone'), no2: get('nitrogen_dioxide'), co: get('carbon_monoxide'), pollen, hourly };
  }catch(e){ return { ok: false }; }
}
export async function fetchAirQuality(lat, lon){
  /* ground monitors fetched in parallel so a slow model can never block real data */
  const groundP = AIRNOW_PROXY
    ? fetchJSON(`${AIRNOW_PROXY}/?lat=${(+lat).toFixed(4)}&lon=${(+lon).toFixed(4)}`, {}, 9000).then(o => normalizeAirnow(o, lat, lon)).catch(() => null)
    : Promise.resolve(null);
  const [model, ground] = await Promise.all([fetchAirModel(lat, lon), groundP]);
  if(!model.ok && !ground) return { ok: false };
  const base = model.ok ? model : { ok: true, aqi: null, dominant: null, pm25: null, pm10: null, ozone: null, no2: null, co: null, pollen: [], hourly: [] };
  if(ground) Object.assign(base, { aqi: ground.aqi, dominant: ground.dominant, groundPollutants: ground.pollutants || [], obsLabel: ground.obsLabel || null, source: 'ground' });
  else base.source = 'model';
  return base;
}

/* HRRR-Smoke: NOAA has no stable image API, so probe a few known path shapes across the
   last 8 hourly runs and show the first that loads. None load → link-only section. */
export function hrrrSmokeCandidates(now = new Date()){
  const base = 'https://rapidrefresh.noaa.gov/hrrr/HRRRsmoke/for_web/hrrr_ncep_smoke_jet/';
  const shapes = [r => `${base}${r}/full/nsmoke_full_f00.png`, r => `${base}${r}/full/nsmoke_f00_full.png`, r => `${base}${r}/t1/nsmoke_t1_f00.png`, r => `${base}${r}/full/trc1_sfc_full_f00.png`];
  const out = [];
  for(let back = 1; back <= 8; back++){
    const d = new Date(now.getTime() - back * 3600000);
    const r = d.getUTCFullYear() + String(d.getUTCMonth() + 1).padStart(2, '0') + String(d.getUTCDate()).padStart(2, '0') + String(d.getUTCHours()).padStart(2, '0');
    for(const s of shapes) out.push(s(r));
  }
  return out;
}
export function aqiLabel(v){
  if(v == null) return 'Unknown';
  if(v <= 50) return 'Good';
  if(v <= 100) return 'Moderate';
  if(v <= 150) return 'Unhealthy for sensitive folks';
  if(v <= 200) return 'Unhealthy';
  if(v <= 300) return 'Very unhealthy';
  return 'Hazardous';
}
export function pollenLabel(v){
  if(v == null) return '—';
  if(v <= 1) return 'barely there';
  if(v <= 15) return 'low';
  if(v <= 50) return 'medium';
  return 'high';
}
