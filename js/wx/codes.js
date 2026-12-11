/* WMO weather-code helpers + the filled two-tone Lemons weather glyphs. */
import { boundedMapSet } from '../util.js';

export function codeLabel(c){
  if(c == null) return '—';
  if(c === 0) return 'Clear';
  if(c === 1) return 'Mostly clear';
  if(c === 2) return 'Partly cloudy';
  if(c === 3) return 'Overcast';
  if(c === 45 || c === 48) return 'Fog';
  if(c >= 51 && c <= 55) return 'Drizzle';
  if(c === 56 || c === 57) return 'Freezing drizzle';
  if(c === 66 || c === 67) return 'Freezing rain';
  if((c >= 61 && c <= 65) || c === 80 || c === 81) return 'Rain';
  if(c === 82) return 'Heavy rain';
  if((c >= 71 && c <= 77) || c === 85 || c === 86) return 'Snow';
  if(c >= 95) return 'Thunderstorm';
  return 'Mixed';
}
export const isWet = c => c != null && ((c >= 51 && c <= 67) || (c >= 80 && c <= 82) || c >= 95);
export const isSnow = c => c != null && ((c >= 71 && c <= 77) || c === 85 || c === 86);

export function codeSeverity(c){
  if(c == null) return 99;
  if(c <= 3) return c;
  if(c === 45 || c === 48) return 4;
  if(c >= 51 && c <= 57) return 5;
  if(c >= 61 && c <= 67) return 6;
  if(c >= 71 && c <= 77) return 6.5;
  if(c === 80 || c === 81) return 7;
  if(c === 82 || c === 85 || c === 86) return 7.5;
  if(c >= 95) return 8;
  return 9;
}
/* Most common code; ties choose the calmer icon unless blended precip is genuinely high
   (one thunder vote used to beat one sunny vote). */
export function pickWeatherCode(codes, precipAvg = null){
  const count = {};
  let any = false;
  for(const c of codes) if(c != null && isFinite(c)){ count[c] = (count[c] || 0) + 1; any = true; }
  if(!any) return null;
  const wetTie = typeof precipAvg === 'number' && isFinite(precipAvg) && precipAvg >= 45;
  return +Object.entries(count).sort((a, b) => {
    if(b[1] !== a[1]) return b[1] - a[1];
    const sa = codeSeverity(+a[0]), sb = codeSeverity(+b[0]);
    return wetTie ? sb - sa : sa - sb;
  })[0][0];
}

const iconCache = new Map();
export function iconFor(c, size = 24, night = false){
  const key = `${c ?? 'x'}|${size}|${night ? 1 : 0}`;
  const hit = iconCache.get(key);
  if(hit) return hit;
  const S = `class="wxicon" width="${size}" height="${size}" viewBox="0 0 48 48" aria-hidden="true"`;
  const sun = `<g class="wxsun"><circle cx="18" cy="17" r="8"/><path class="wxrays" d="M18 3v4M18 27v4M4 17h4M28 17h4M8.1 7.1l2.8 2.8M25.1 24.1l2.8 2.8M27.9 7.1l-2.8 2.8M10.9 24.1l-2.8 2.8"/></g>`;
  const moon = `<path class="wxmoon" d="M27.4 6.2A11 11 0 1 0 36 24.8 12.3 12.3 0 0 1 27.4 6.2Z"/>`;
  const cloud = `<path class="wxcloud" d="M13 35h22.5a7.5 7.5 0 0 0 1.2-14.9A10.2 10.2 0 0 0 17 18.3 7.5 7.5 0 0 0 13 35Z"/>`;
  const small = `<path class="wxcloud" d="M16 36h19a6.4 6.4 0 0 0 1-12.7 8.7 8.7 0 0 0-16.8-1.5A6.4 6.4 0 0 0 16 36Z"/>`;
  const drops = `<path class="wxrain" d="M18 39l-2 5M27 39l-2 5M36 39l-2 5"/>`;
  const drizzle = `<path class="wxrain thin" d="M19 40l-1 2M27 40l-1 2M35 40l-1 2"/>`;
  const snow = `<g class="wxsnow"><circle cx="18" cy="41" r="1.8"/><circle cx="27" cy="44" r="1.8"/><circle cx="36" cy="41" r="1.8"/></g>`;
  let body;
  if(c === 0 || c === 1) body = night ? moon : sun;
  else if(c === 2) body = (night ? moon : sun) + small;
  else if(c === 3) body = cloud;
  else if(c === 45 || c === 48) body = small + `<path class="wxfog" d="M10 39h28M15 44h20"/>`;
  else if(c >= 51 && c <= 57) body = cloud + drizzle;
  else if(isSnow(c)) body = cloud + snow;
  else if(c >= 95) body = cloud + `<path class="wxbolt" d="M26 35h7l-5 6h5l-9 7 3-6h-5Z"/>`;
  else if(c >= 61) body = cloud + drops;
  else body = cloud;
  return boundedMapSet(iconCache, key, `<svg ${S}>${body}</svg>`, 120);
}
