/* Unit-aware formatting. Everything is stored metric; the unit only changes display. */
import { cToF, kmhToMph, dateFormatter } from '../util.js';
import { state } from '../state.js';

export const T = c => c == null ? '—' : Math.round(state.unit === 'F' ? cToF(c) : c);
export const W = k => k == null ? '—' : Math.round(state.unit === 'F' ? kmhToMph(k) : k);
export const windUnit = () => state.unit === 'F' ? 'mph' : 'km/h';
export const degDelta = c => state.unit === 'F' ? c * 9 / 5 : c;
export const P = mm => mm == null ? '—' : state.unit === 'F' ? `${(mm / 25.4).toFixed(mm / 25.4 < .1 ? 2 : 1)} in` : `${mm.toFixed(mm < 10 ? 1 : 0)} mm`;
export const SNOW = cm => cm == null ? '—' : state.unit === 'F' ? `${(cm / 2.54).toFixed(cm / 2.54 < 1 ? 1 : 0)} in` : `${cm.toFixed(cm < 10 ? 1 : 0)} cm`;
const DIRS = ['N','NNE','NE','ENE','E','ESE','SE','SSE','S','SSW','SW','WSW','W','WNW','NW','NNW'];
export const windDir = deg => deg == null || !isFinite(deg) ? '' : DIRS[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16];
export const windText = (kmh, dir) => kmh == null ? '—' : `${windDir(dir) ? windDir(dir) + ' ' : ''}${W(kmh)} ${windUnit()}`;
export const visText = m => m == null ? '—' : state.unit === 'F' ? `${(m / 1609.344).toFixed(m < 16093 ? 1 : 0)} mi` : `${(m / 1000).toFixed(m < 10000 ? 1 : 0)} km`;
export function durText(sec){
  if(sec == null || !isFinite(sec)) return '—';
  const h = Math.floor(sec / 3600), m = Math.round((sec - h * 3600) / 60);
  return `${h} hr${h === 1 ? '' : 's'} ${m} min`;
}
export const fmt = (key, opts) => dateFormatter(key, 'en-US', { ...opts, timeZone: state.tz || undefined });
export const hourLabel = epochH => fmt('h', { hour: 'numeric' }).format(new Date(epochH * 3600000)).replace(' AM', 'a').replace(' PM', 'p');
export const timeLabel = d => fmt('hm', { hour: 'numeric', minute: '2-digit' }).format(d instanceof Date ? d : new Date(d));
