/* Forecast sources. Every Open-Meteo call uses timeformat=unixtime: its ISO times
   carry no offset, and parsing them in the *browser's* zone shifted every hour for
   places outside your own time zone.

   Each weather source resolves to:
   { id, name, ok, current:{tempC,feelsC,humidity,windKmh,code,precip},
     hourly: Map(epochHour -> {tempC, precip, code}),
     daily:  Map('YYYY-MM-DD' -> {hiC, loC, precip, code}),
     rawRows? (bucketed into local days later, once the location's time zone is known) } */
import { fetchJSON, median } from '../util.js';
import { dateKeyAt } from '../state.js';
import { pickWeatherCode } from './codes.js';
import { DAILY_FETCH_DAYS } from '../state.js';

const OM = 'https://api.open-meteo.com/v1/forecast';
const coords = (lat, lon) => `latitude=${(+lat).toFixed(4)}&longitude=${(+lon).toFixed(4)}`;
const omDate = (t, tz) => dateKeyAt(new Date((t + 43200) * 1000), tz);   // local midnight + 12h → that day
const nowH = () => Math.floor(Date.now() / 3600000);

/* ---- 1. Open-Meteo multi-model (every model below, one call) ----
   `key` is Open-Meteo's own name for the model and doubles as the source id. `where` keeps a
   regional model out of the request when the spot is outside its map. */
export const probablyConus = (lat, lon) => lat >= 20 && lat <= 55 && lon >= -130 && lon <= -60;
export const NBM_ID = 'ncep_nbm_conus';
export const OM_MODELS = [
  { key: 'ecmwf_ifs', name: 'ECMWF IFS 9km' },
  { key: 'ecmwf_aifs025_single', name: 'ECMWF AIFS (AI)' },
  { key: 'gfs_seamless', name: 'NOAA GFS' },
  { key: 'ncep_aigfs025', name: 'NOAA AIGFS (AI)' },
  { key: NBM_ID, name: 'NOAA NBM', where: probablyConus },
  { key: 'icon_seamless', name: 'DWD ICON' },
  { key: 'ukmo_seamless', name: 'UK Met Office' },
  { key: 'meteofrance_seamless', name: 'Météo-France' },
  { key: 'gem_seamless', name: 'Env. Canada GEM' },
  { key: 'jma_seamless', name: 'JMA Japan' }
];
const H_FIELDS = 'temperature_2m,apparent_temperature,relative_humidity_2m,precipitation_probability,weather_code,wind_speed_10m';
const D_FIELDS = 'temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code';

function omSource(d, id, name, pick){
  const hh = d.hourly || {}, dd = d.daily || {}, tz = d.timezone;
  const temps = pick(hh, 'temperature_2m');
  if(!temps.some(v => v != null)) return { id, name, ok: false };
  const pp = pick(hh, 'precipitation_probability'), code = pick(hh, 'weather_code'), feels = pick(hh, 'apparent_temperature'),
        rh = pick(hh, 'relative_humidity_2m'), wind = pick(hh, 'wind_speed_10m');
  const hourly = new Map();
  const times = (hh.time || []).map(t => Math.round(t / 3600));
  times.forEach((h, i) => { if(temps[i] != null) hourly.set(h, { tempC: temps[i], precip: pp[i] ?? null, code: code[i] ?? null }); });
  const hi = pick(dd, 'temperature_2m_max'), lo = pick(dd, 'temperature_2m_min'), dp = pick(dd, 'precipitation_probability_max'), dc = pick(dd, 'weather_code');
  const daily = new Map();
  (dd.time || []).forEach((t, i) => {
    if(hi[i] == null && lo[i] == null) return;
    daily.set(omDate(t, tz), { hiC: hi[i] ?? null, loC: lo[i] ?? null, precip: dp[i] ?? null, code: dc[i] ?? null });
  });
  const ni = Math.max(0, times.findIndex(h => h >= nowH()));
  const current = { tempC: temps[ni], feelsC: feels[ni] ?? null, humidity: rh[ni] ?? null, windKmh: wind[ni] ?? null, code: code[ni] ?? null, precip: pp[ni] ?? null };
  return { id, name, ok: true, current, hourly, daily };
}

const omUrl = (lat, lon, models) => `${OM}?${coords(lat, lon)}&hourly=${H_FIELDS}&daily=${D_FIELDS}${models ? `&models=${models}` : ''}&timezone=auto&timeformat=unixtime&forecast_days=${DAILY_FETCH_DAYS}&wind_speed_unit=kmh`;
export async function fetchOpenMeteo(lat, lon){
  const wanted = OM_MODELS.filter(m => !m.where || m.where(lat, lon));
  try{
    const d = await fetchJSON(omUrl(lat, lon, wanted.map(m => m.key).join(',')));
    return { tz: d.timezone, list: wanted.map(m => omSource(d, m.key, m.name, (o, k) => o[`${k}_${m.key}`] || o[k] || [])) };
  }catch(e){}
  /* One model name the API doesn't know rejects the whole request (a renamed ECMWF key once
     quietly turned seven models into one). So ask for each on its own and keep whoever answers. */
  const each = await Promise.all(wanted.map(m => fetchJSON(omUrl(lat, lon, m.key))
    .then(d => ({ tz: d.timezone, src: omSource(d, m.key, m.name, (o, k) => o[k] || o[`${k}_${m.key}`] || []) }), () => ({ tz: null, src: { id: m.key, name: m.name, ok: false } }))));
  if(each.some(x => x.src.ok)) return { tz: each.find(x => x.tz)?.tz || null, list: each.map(x => x.src) };
  /* nothing at all: one best_match call keeps Open-Meteo in the blend */
  return fetchOpenMeteoSingle(lat, lon);
}
async function fetchOpenMeteoSingle(lat, lon){
  try{
    const d = await fetchJSON(`${OM}?${coords(lat, lon)}&hourly=${H_FIELDS}&daily=${D_FIELDS}&timezone=auto&timeformat=unixtime&forecast_days=${DAILY_FETCH_DAYS}&wind_speed_unit=kmh`);
    return { tz: d.timezone, list: [omSource(d, 'om_best', 'Open-Meteo blend', (o, k) => o[k] || [])] };
  }catch(e){ return { tz: null, list: [{ id: 'om_best', name: 'Open-Meteo blend', ok: false }] }; }
}

/* Best-match feed for the richer secondary metrics (and today's sunrise/sunset).
   Headline temps/precip still come from the multi-source squeeze. */
export async function fetchForecastDetails(lat, lon){
  const hf = ['temperature_2m','apparent_temperature','relative_humidity_2m','dew_point_2m','precipitation_probability','precipitation','rain','snowfall','weather_code','cloud_cover','visibility','surface_pressure','wind_speed_10m','wind_direction_10m','wind_gusts_10m','is_day','uv_index'];
  const df = ['temperature_2m_max','temperature_2m_min','apparent_temperature_max','apparent_temperature_min','precipitation_probability_max','precipitation_sum','rain_sum','snowfall_sum','precipitation_hours','weather_code','uv_index_max','wind_speed_10m_max','wind_gusts_10m_max','wind_direction_10m_dominant','sunrise','sunset','daylight_duration','sunshine_duration'];
  const d = await fetchJSON(`${OM}?${coords(lat, lon)}&hourly=${hf.join(',')}&daily=${df.join(',')}&timezone=auto&timeformat=unixtime&forecast_days=${DAILY_FETCH_DAYS}&wind_speed_unit=kmh`);
  const hh = d.hourly || {}, dd = d.daily || {}, tz = d.timezone;
  const g = (o, k, i) => o[k]?.[i] ?? null;
  const hourly = new Map();
  (hh.time || []).forEach((t, i) => hourly.set(Math.round(t / 3600), {
    tempC: g(hh,'temperature_2m',i), feelsC: g(hh,'apparent_temperature',i), humidity: g(hh,'relative_humidity_2m',i),
    dewC: g(hh,'dew_point_2m',i), precip: g(hh,'precipitation_probability',i), precipMm: g(hh,'precipitation',i),
    rainMm: g(hh,'rain',i), snowCm: g(hh,'snowfall',i), code: g(hh,'weather_code',i), cloud: g(hh,'cloud_cover',i),
    visibilityM: g(hh,'visibility',i), pressureHpa: g(hh,'surface_pressure',i), windKmh: g(hh,'wind_speed_10m',i),
    windDir: g(hh,'wind_direction_10m',i), gustKmh: g(hh,'wind_gusts_10m',i), isDay: g(hh,'is_day',i), uv: g(hh,'uv_index',i)
  }));
  const daily = new Map();
  (dd.time || []).forEach((t, i) => {
    const ts = k => { const v = g(dd, k, i); return v == null ? null : new Date(v * 1000); };
    daily.set(omDate(t, tz), {
      hiC: g(dd,'temperature_2m_max',i), loC: g(dd,'temperature_2m_min',i), feelsHiC: g(dd,'apparent_temperature_max',i), feelsLoC: g(dd,'apparent_temperature_min',i),
      precip: g(dd,'precipitation_probability_max',i), precipMm: g(dd,'precipitation_sum',i), rainMm: g(dd,'rain_sum',i), snowCm: g(dd,'snowfall_sum',i),
      precipHours: g(dd,'precipitation_hours',i), code: g(dd,'weather_code',i), uv: g(dd,'uv_index_max',i), windKmh: g(dd,'wind_speed_10m_max',i),
      gustKmh: g(dd,'wind_gusts_10m_max',i), windDir: g(dd,'wind_direction_10m_dominant',i), sunrise: ts('sunrise'), sunset: ts('sunset'),
      daylightSec: g(dd,'daylight_duration',i), sunshineSec: g(dd,'sunshine_duration',i)
    });
  });
  return { ok: true, tz, hourly, daily };
}

/* ---- daily accuracy guidance: NBM (US) + three ensemble means ---- */
async function fetchNBMDaily(lat, lon){
  if(!probablyConus(lat, lon)) return null;
  try{
    const d = await fetchJSON(`${OM}?${coords(lat, lon)}&daily=${D_FIELDS}&models=${NBM_ID}&timezone=auto&timeformat=unixtime&forecast_days=11`);
    const dd = d.daily || {}, daily = new Map();
    (dd.time || []).forEach((t, i) => daily.set(omDate(t, d.timezone), {
      hiC: dd.temperature_2m_max?.[i] ?? null, loC: dd.temperature_2m_min?.[i] ?? null,
      precip: dd.precipitation_probability_max?.[i] ?? null, code: dd.weather_code?.[i] ?? null
    }));
    return { id: 'nbm', name: 'NOAA NBM', daily };
  }catch(e){ return null; }
}
const DAILY_ENSEMBLES = [
  { id: 'ens_ecmwf', name: 'ECMWF ensemble', model: 'ecmwf_ifs025_ensemble_mean', weight: 1.35 },
  { id: 'ens_gefs', name: 'NOAA GEFS ensemble', model: 'ncep_gefs05_ensemble_mean', weight: 1.0 },
  { id: 'ens_gem', name: 'Canada GEPS ensemble', model: 'gem_global_ensemble_mean', weight: .9 }
];
async function fetchOneDailyEnsemble(lat, lon, def){
  try{
    const d = await fetchJSON(`https://ensemble-api.open-meteo.com/v1/ensemble?${coords(lat, lon)}&hourly=temperature_2m,temperature_2m_spread&daily=temperature_2m_max,temperature_2m_min&models=${def.model}&timezone=auto&timeformat=unixtime&forecast_days=${DAILY_FETCH_DAYS}`, {}, 15000);
    const hh = d.hourly || {}, byDate = {};
    (hh.time || []).forEach((t, i) => {
      const date = dateKeyAt(new Date(t * 1000), d.timezone), v = hh.temperature_2m?.[i], sp = hh.temperature_2m_spread?.[i];
      const rec = byDate[date] || (byDate[date] = { temps: [], spreads: [] });
      if(typeof v === 'number') rec.temps.push(v);
      if(typeof sp === 'number') rec.spreads.push(sp);
    });
    const dd = d.daily || {}, daily = new Map();
    const dates = dd.time ? dd.time.map(t => omDate(t, d.timezone)) : Object.keys(byDate);
    dates.forEach((date, i) => {
      const r = byDate[date] || { temps: [], spreads: [] };
      const hi = dd.temperature_2m_max?.[i], lo = dd.temperature_2m_min?.[i];
      const hiC = typeof hi === 'number' ? hi : (r.temps.length ? Math.max(...r.temps) : null);
      const loC = typeof lo === 'number' ? lo : (r.temps.length ? Math.min(...r.temps) : null);
      if(hiC == null && loC == null) return;
      daily.set(date, { hiC, loC, spreadC: r.spreads.length ? median(r.spreads) : null });
    });
    return { ...def, daily };
  }catch(e){ return null; }
}
export async function fetchDailyGuidance(lat, lon){
  const [nbm, ...ens] = await Promise.all([fetchNBMDaily(lat, lon), ...DAILY_ENSEMBLES.map(x => fetchOneDailyEnsemble(lat, lon, x))]);
  return { nbm, ensembles: ens.filter(Boolean) };
}

/* ---- beyond day 10: ECMWF EC46 weekly anomalies. A pattern signal, never daily numbers. ---- */
export async function fetchOutlook(lat, lon){
  const d = await fetchJSON(`https://seasonal-api.open-meteo.com/v1/seasonal?${coords(lat, lon)}&daily=temperature_2m_max&weekly=temperature_2m_anomaly,precipitation_anomaly&models=ecmwf_ec46_ensemble_mean&timezone=auto&forecast_days=46`, {}, 18000);
  const ww = d.weekly || {};
  const col = prefix => ww[Object.keys(ww).find(k => k === prefix || k.startsWith(prefix + '_')) ] || [];
  const tA = col('temperature_2m_anomaly'), pA = col('precipitation_anomaly');
  const weeks = (ww.time || []).map((date, i) => ({ date: String(date).slice(0, 10), tempAnomC: tA[i] ?? null, precipAnom: pA[i] ?? null }))
    .filter(w => w.tempAnomC != null || w.precipAnom != null);
  return { ok: weeks.length > 0, weeks };
}

/* ---- 2. NWS / weather.gov (US only) ---- */
function nwsCode(txt = ''){
  const s = txt.toLowerCase();
  if(s.includes('thunder')) return 95;
  if(s.includes('snow') || s.includes('flurr') || s.includes('blizzard')) return 71;
  if(s.includes('sleet') || s.includes('ice') || s.includes('freezing')) return 67;
  if(s.includes('drizzle')) return 53;
  if(s.includes('rain') || s.includes('shower')) return 61;
  if(s.includes('fog') || s.includes('haze') || s.includes('smoke')) return 45;
  if(s.includes('mostly cloudy') || s.includes('overcast')) return 3;
  if(s.includes('partly') || s.includes('mostly sunny') || s.includes('mostly clear')) return 2;
  if(s.includes('sunny') || s.includes('clear') || s.includes('fair')) return 0;
  if(s.includes('cloud')) return 3;
  return null;
}
const nextDate = ds => { const [y, m, d] = ds.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10); };
export async function fetchNWS(lat, lon){
  const base = { id: 'nws', name: 'NWS · weather.gov' };
  try{
    const pt = await fetchJSON(`https://api.weather.gov/points/${(+lat).toFixed(4)},${(+lon).toFixed(4)}`, {}, 8000);
    const [hf, df] = await Promise.all([fetchJSON(pt.properties.forecastHourly, {}, 9000), fetchJSON(pt.properties.forecast, {}, 9000)]);
    const toC = p => p.temperatureUnit === 'F' ? (p.temperature - 32) * 5 / 9 : p.temperature;
    const hourly = new Map();
    for(const p of hf.properties.periods || []){
      hourly.set(Math.floor(Date.parse(p.startTime) / 3600000), { tempC: toC(p), precip: p.probabilityOfPrecipitation?.value ?? null, code: nwsCode(p.shortForecast) });
    }
    const daily = new Map();
    const rec = date => daily.get(date) || daily.set(date, { hiC: null, loC: null, precip: null, code: null }).get(date);
    for(const p of df.properties.periods || []){
      const date = p.startTime.slice(0, 10);   // startTime carries the local offset, so this is the local date
      const pp = p.probabilityOfPrecipitation?.value;
      if(p.isDaytime){
        const r = rec(date); r.hiC = toC(p); r.code = nwsCode(p.shortForecast);
        if(pp != null) r.precip = Math.max(r.precip ?? 0, pp);
      }else{
        /* “Tonight” bottoms out tomorrow morning — that's the low the models call tomorrow's */
        rec(nextDate(date)).loC = toC(p);
        const r = rec(date); if(r.code == null) r.code = nwsCode(p.shortForecast);
        if(pp != null) r.precip = Math.max(r.precip ?? 0, pp);
      }
    }
    const first = (hf.properties.periods || [])[0];
    const current = first ? {
      tempC: toC(first), feelsC: null, humidity: first.relativeHumidity?.value ?? null,
      windKmh: (parseFloat(first.windSpeed) || 0) * 1.60934 || null, code: nwsCode(first.shortForecast),
      precip: first.probabilityOfPrecipitation?.value ?? null
    } : null;
    return { ...base, ok: true, current, hourly, daily };
  }catch(e){ return { ...base, ok: false }; }
}
export async function fetchNWSAlerts(lat, lon){
  try{
    const d = await fetchJSON(`https://api.weather.gov/alerts/active?point=${(+lat).toFixed(4)},${(+lon).toFixed(4)}`, {}, 9000);
    return (d.features || []).slice(0, 4).map(f => {
      const p = f.properties || {};
      return { event: p.event || 'Weather Alert', headline: p.headline || p.event || 'Weather Alert', severity: p.severity || '',
        expires: p.expires || p.ends || null, instruction: p.instruction || '', description: p.description || '' };
    });
  }catch(e){ return []; }
}

/* ---- 3. MET Norway (daily buckets built later in the location's zone) ---- */
function metCode(sym = ''){
  const s = sym.split('_')[0];
  if(s.includes('thunder')) return 95;
  const map = { clearsky:0, fair:1, partlycloudy:2, cloudy:3, fog:45, lightrain:61, rain:63, heavyrain:65,
    lightrainshowers:80, rainshowers:80, heavyrainshowers:82, lightsleet:67, sleet:67, heavysleet:67,
    lightsleetshowers:67, sleetshowers:67, heavysleetshowers:67, lightsnow:71, snow:73, heavysnow:75,
    lightsnowshowers:85, snowshowers:85, heavysnowshowers:86 };
  return map[s] ?? null;
}
export async function fetchMetNo(lat, lon){
  const base = { id: 'metno', name: 'MET Norway' };
  try{
    const d = await fetchJSON(`https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${(+lat).toFixed(4)}&lon=${(+lon).toFixed(4)}`);
    const ts = d.properties.timeseries || [];
    const hourly = new Map(), rawRows = [];
    for(const row of ts){
      const det = row.data?.instant?.details; if(!det) continue;
      const code = metCode(row.data?.next_1_hours?.summary?.symbol_code || row.data?.next_6_hours?.summary?.symbol_code || '');
      const h = Math.floor(Date.parse(row.time) / 3600000);
      hourly.set(h, { tempC: det.air_temperature, precip: null, code });
      rawRows.push({ h, tempC: det.air_temperature, code, pp: null });
    }
    const c = ts[0]?.data?.instant?.details;
    const current = c ? { tempC: c.air_temperature, feelsC: null, humidity: c.relative_humidity ?? null,
      windKmh: c.wind_speed != null ? c.wind_speed * 3.6 : null, code: metCode(ts[0].data?.next_1_hours?.summary?.symbol_code || ''), precip: null } : null;
    return { ...base, ok: true, current, hourly, daily: new Map(), rawRows };
  }catch(e){ return { ...base, ok: false }; }
}

/* ---- 4. Bright Sky (DWD — Germany only) ---- */
function bsCode(cond = ''){
  const map = { 'clear-day':0, 'clear-night':0, 'partly-cloudy-day':2, 'partly-cloudy-night':2, cloudy:3, fog:45, rain:61, sleet:67, snow:71, hail:77, thunderstorm:95, wind:3, dry:1 };
  return map[cond] ?? null;
}
export async function fetchBrightSky(lat, lon){
  if(lat < 47 || lat > 55.2 || lon < 5.5 || lon > 15.5) return null; // outside Germany — skip quietly
  const base = { id: 'brightsky', name: 'Bright Sky · DWD' };
  try{
    const iso = t => new Date(t).toISOString().slice(0, 10);
    const d = await fetchJSON(`https://api.brightsky.dev/weather?lat=${lat}&lon=${lon}&date=${iso(Date.now())}&last_date=${iso(Date.now() + 15 * 864e5)}`);
    const hourly = new Map(), rawRows = [];
    for(const w of d.weather || []){
      if(w.temperature == null) continue;
      const code = bsCode(w.icon || w.condition), h = Math.floor(Date.parse(w.timestamp) / 3600000);
      hourly.set(h, { tempC: w.temperature, precip: w.precipitation_probability ?? null, code });
      rawRows.push({ h, tempC: w.temperature, code, pp: w.precipitation_probability ?? null });
    }
    const c = hourly.get(nowH()) || hourly.get(nowH() + 1);
    const current = c ? { tempC: c.tempC, feelsC: null, humidity: null, windKmh: null, code: c.code, precip: c.precip } : null;
    return { ...base, ok: true, current, hourly, daily: new Map(), rawRows };
  }catch(e){ return { ...base, ok: false }; }
}

/* Build local-calendar days from hourly rows (MET Norway, Bright Sky) once tz is known. */
export function bucketDaily(src, tz){
  if(!src?.rawRows) return;
  const by = {};
  for(const r of src.rawRows){
    const date = dateKeyAt(new Date(r.h * 3600000), tz);
    const b = by[date] || (by[date] = { temps: [], codes: [], pp: [] });
    b.temps.push(r.tempC); if(r.code != null) b.codes.push(r.code); if(r.pp != null) b.pp.push(r.pp);
  }
  src.daily = new Map();
  for(const [date, v] of Object.entries(by)){
    if(v.temps.length < 4) continue;   // partial day at the edges
    src.daily.set(date, { hiC: Math.max(...v.temps), loC: Math.min(...v.temps), precip: v.pp.length ? Math.max(...v.pp) : null, code: pickWeatherCode(v.codes) });
  }
  delete src.rawRows;
}
