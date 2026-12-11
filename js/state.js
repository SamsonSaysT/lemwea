/* App state + location-local time helpers. */
import { store, dateFormatter, boundedMapSet } from './util.js';

export const TABS = ['current', 'hourly', 'daily', 'radar', 'air'];
export const DAILY_DAYS = 10;            // the reliable list
export const DAILY_FETCH_DAYS = 16;      // models still fetched this far so days 6–10 get ensemble weighting

function parseSharedLocation(){
  const p = new URLSearchParams(location.search);
  const lat = parseFloat(p.get('lat')), lon = parseFloat(p.get('lon'));
  if(!isFinite(lat) || !isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { lat, lon, name: p.get('name') || 'Shared spot', admin: p.get('admin') || '' };
}

export const state = {
  // Plain visits always start at “Where are you, Lemons?”.
  // Only a shared ?lat=&lon= link starts directly on a forecast.
  loc: parseSharedLocation(),
  unit: store.get('lemons.unit', 'F'),
  hourlyHours: store.get('lemons.hourlyHours', 24),
  savedPlaces: store.get('lemons.savedPlaces', []),
  tz: undefined,
  sun: null,                 // {sunrise: Date, sunset: Date}
  sources: [], okSources: [],
  alerts: [], air: null,
  detail: null,              // best-match secondary metrics feed
  outlook: null,             // EC46 weekly anomalies (pattern signal only)
  dailyGuidance: null,       // NBM + ensemble means
  historyCache: {},
  tab: 'current',
  radar: null,
  updated: 0
};

export const okSources = () => state.okSources;
export function isCurrentLocation(lat, lon){
  return !!state.loc && Math.abs(+state.loc.lat - +lat) < 1e-7 && Math.abs(+state.loc.lon - +lon) < 1e-7;
}
export const locKey = l => `${(+l.lat).toFixed(5)},${(+l.lon).toFixed(5)}`;

/* ---------- location-local calendar helpers ---------- */
export function dateKeyAt(date, tz = state.tz || 'UTC'){
  const fmt = dateFormatter('date-key', 'en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' });
  return fmt.format(date); // en-CA gives YYYY-MM-DD
}
const ldhCache = new Map();
export function localDateHour(epochH){
  const tz = state.tz || 'UTC', key = `${tz}|${epochH}`;
  const hit = ldhCache.get(key);
  if(hit) return hit;
  const fmt = dateFormatter('date-hour', 'en-US', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' });
  const v = {};
  for(const p of fmt.formatToParts(new Date(epochH * 3600000))) v[p.type] = p.value;
  return boundedMapSet(ldhCache, key, { date: `${v.year}-${v.month}-${v.day}`, hour: +v.hour % 24 }, 4096);
}
/* A 'YYYY-MM-DD' string as a Date at local noon in the *browser* zone — only for
   weekday/day-number labels, where the browser zone doesn't matter. */
export const noonOf = ds => new Date(ds + 'T12:00:00');
export const todayKey = () => dateKeyAt(new Date());
