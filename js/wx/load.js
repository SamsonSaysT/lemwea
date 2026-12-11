/* Fetch every source in parallel and commit them to state in one go. */
import { state, locKey } from '../state.js';
import { fetchOpenMeteo, fetchForecastDetails, fetchDailyGuidance, fetchOutlook, fetchNWS, fetchNWSAlerts, fetchMetNo, fetchBrightSky, bucketDaily } from './sources.js';
import { fetchAirQuality } from './air.js';
import { resetBlendMemo } from './blend.js';
import { solarTimes } from '../ui/sky.js';

let seq = 0;
export const cancelWeatherLoad = () => { seq++; };

/* Resolves 'ok' | 'empty' | 'stale' (a newer load or location change won the race). */
export async function loadWeather(){
  const mine = ++seq;
  const loc = state.loc, key = locKey(loc), { lat, lon } = loc;
  const wrap = p => p.then(value => value, () => null);
  const [om, nws, met, bright, alerts, air, detail, outlook, guidance] = await Promise.all([
    wrap(fetchOpenMeteo(lat, lon)), wrap(fetchNWS(lat, lon)), wrap(fetchMetNo(lat, lon)), wrap(fetchBrightSky(lat, lon)),
    wrap(fetchNWSAlerts(lat, lon)), wrap(fetchAirQuality(lat, lon)), wrap(fetchForecastDetails(lat, lon)),
    wrap(fetchOutlook(lat, lon)), wrap(fetchDailyGuidance(lat, lon))
  ]);
  if(mine !== seq || !state.loc || locKey(state.loc) !== key) return 'stale';

  /* the location's own zone, from whichever Open-Meteo answer came back */
  state.tz = om?.tz || detail?.tz || state.tz || Intl.DateTimeFormat().resolvedOptions().timeZone;
  const sources = [...(om?.list || []), nws, met, bright].filter(Boolean);
  for(const s of sources) bucketDaily(s, state.tz);

  state.sources = sources;
  state.okSources = sources.filter(s => s.ok);
  state.alerts = alerts || [];
  state.air = air || { ok: false };
  state.detail = detail;
  state.outlook = outlook?.ok ? outlook : null;
  state.dailyGuidance = guidance;
  const today = detail?.daily ? [...detail.daily.values()][0] : null;
  const calc = solarTimes(lat, lon);
  state.sun = { sunrise: today?.sunrise || calc?.sunrise || null, sunset: today?.sunset || calc?.sunset || null };
  state.updated = Date.now();
  resetBlendMemo();
  return state.okSources.length ? 'ok' : 'empty';
}
