/* Sun + moon math, and the little sky strip (its icons are secret doors). */
import { dateFormatter, esc } from '../util.js';
import { state } from '../state.js';

const RAD = Math.PI / 180;

export function skyTime(d){
  if(!d) return '—';
  d = d instanceof Date ? d : new Date(d);
  return dateFormatter('time-minute', 'en-US', { hour: 'numeric', minute: '2-digit', timeZone: state.tz || undefined })
    .format(d).replace(' AM', 'a').replace(' PM', 'p');
}

/* pure-math backup so sunrise/sunset never go missing (±2 min) */
export function solarTimes(lat, lon, offsetDays = 0){
  const now = new Date(Date.now() + offsetDays * 86400000);
  const doy = Math.floor((now.getTime() - Date.UTC(now.getUTCFullYear(), 0, 0)) / 86400000);
  const decl = -23.44 * Math.cos(RAD * (360 / 365) * (doy + 10));
  const cosHA = Math.cos(RAD * 90.833) / (Math.cos(RAD * lat) * Math.cos(RAD * decl)) - Math.tan(RAD * lat) * Math.tan(RAD * decl);
  if(cosHA < -1 || cosHA > 1) return null; // polar day/night
  const ha = Math.acos(cosHA) / RAD, B = RAD * (360 / 365) * (doy - 81);
  const eot = 9.87 * Math.sin(2 * B) - 7.53 * Math.cos(B) - 1.5 * Math.sin(B);
  const noonMin = 720 - 4 * lon - eot;
  const dayUTC = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return { sunrise: new Date(dayUTC + (noonMin - 4 * ha) * 60000), sunset: new Date(dayUTC + (noonMin + 4 * ha) * 60000) };
}

/* Sun altitude/azimuth (degrees; azimuth from north, clockwise). Good to ~0.5° — plenty for lighting a lemon. */
export function solarPosition(lat, lon, date = new Date()){
  const n = date.getTime() / 86400000 + 2440587.5 - 2451545.0;
  const L = (280.460 + 0.9856474 * n) % 360, g = ((357.528 + 0.9856003 * n) % 360) * RAD;
  const lambda = (L + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * RAD, eps = (23.439 - 0.0000004 * n) * RAD;
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda)), dec = Math.asin(Math.sin(eps) * Math.sin(lambda));
  const gmst = ((18.697374558 + 24.06570982441908 * n) % 24 + 24) % 24;
  const ha = (gmst * 15 + lon) * RAD - ra, phi = lat * RAD;
  const alt = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(ha));
  const az = Math.atan2(-Math.sin(ha), Math.tan(dec) * Math.cos(phi) - Math.sin(phi) * Math.cos(ha));
  return { altitude: alt / RAD, azimuth: (az / RAD + 360) % 360 };
}

const SYNODIC = 29.530588853;
export function moonPhaseAt(at = Date.now()){
  const t = at instanceof Date ? at.getTime() : +at;
  const days = t / 86400000 - Date.UTC(2000, 0, 6, 18, 14) / 86400000;
  const age = ((days % SYNODIC) + SYNODIC) % SYNODIC;
  const frac = (1 - Math.cos(2 * Math.PI * age / SYNODIC)) / 2, waxing = age < SYNODIC / 2;
  const name = frac < .06 ? 'New moon' : frac < .35 ? (waxing ? 'Waxing crescent' : 'Waning crescent')
    : frac < .65 ? (waxing ? 'First quarter' : 'Last quarter') : frac < .94 ? (waxing ? 'Waxing gibbous' : 'Waning gibbous') : 'Full moon';
  const toFull = waxing ? SYNODIC / 2 - age : SYNODIC - age + SYNODIC / 2;
  return { frac, waxing, name, age, synodic: SYNODIC, nextFull: new Date(t + toFull * 86400000), nextNew: new Date(t + (SYNODIC - age) * 86400000) };
}
export const moonPhase = () => moonPhaseAt(Date.now());

/* Un-lit part of the disc (waxing orientation: shadow on the left). The terminator is a
   half-ellipse whose x-radius follows the phase. Mirror the group for waning. */
export function moonShadowPath(cx, cy, r, frac){
  if(frac >= .99) return '';
  if(frac <= .01) return `M ${cx - r} ${cy} a ${r} ${r} 0 1 0 ${r * 2} 0 a ${r} ${r} 0 1 0 ${-r * 2} 0 Z`;
  const rx = (Math.abs(Math.cos(Math.PI * frac)) * r).toFixed(2);
  return `M ${cx} ${cy - r} A ${r} ${r} 0 0 0 ${cx} ${cy + r} A ${rx} ${r} 0 0 ${frac < .5 ? 0 : 1} ${cx} ${cy - r} Z`;
}
function moonIcon(frac, waxing){
  const shadow = moonShadowPath(12, 12, 7.5, frac);
  const flip = waxing ? '' : ' transform="scale(-1 1) translate(-24 0)"';
  return `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
    <circle cx="12" cy="12" r="7.5" fill="var(--zest)"/>
    ${shadow ? `<g${flip}><path d="${shadow}" fill="var(--moonshade)"/></g>` : ''}
    <circle cx="12" cy="12" r="7.5" fill="none" stroke="var(--ink)" stroke-width="1.3"/></svg>`;
}
function sunHalfIcon(rise){
  const half = rise
    ? `<path d="M5 14a7 7 0 0 1 14 0Z" fill="var(--zest)" stroke="var(--ink)" stroke-width="1.3" stroke-linejoin="round"/><path d="M12 5.4V3.4M6.6 8.2 5.2 6.8M17.4 8.2l1.4-1.4" stroke="var(--rind)" stroke-width="1.4" stroke-linecap="round"/>`
    : `<path d="M5 14a7 7 0 0 1 14 0Z" fill="var(--zest)" stroke="var(--ink)" stroke-width="1.3" stroke-linejoin="round" opacity=".55"/><path d="M12 17.2v3M10 19l2 2 2-2" stroke="var(--ink)" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`;
  return `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">${half}<path d="M2.5 14h19" stroke="var(--ink)" stroke-width="1.3" stroke-linecap="round"/></svg>`;
}

export function renderSkyStrip(){
  let { sunrise, sunset } = state.sun || {};
  if((!sunrise || !sunset) && state.loc){
    const calc = solarTimes(state.loc.lat, state.loc.lon);
    if(calc){ sunrise ||= calc.sunrise; sunset ||= calc.sunset; }
  }
  const moon = moonPhase();
  const bits = [];
  if(sunrise) bits.push(`<button type="button" class="skybit sunpeek" aria-label="Sunrise ${esc(skyTime(sunrise))}">${sunHalfIcon(true)}${skyTime(sunrise)}</button>`);
  if(sunset) bits.push(`<button type="button" class="skybit sunpeek" aria-label="Sunset ${esc(skyTime(sunset))}">${sunHalfIcon(false)}${skyTime(sunset)}</button>`);
  bits.push(`<button type="button" class="skybit" id="moonpeek" aria-label="${esc(moon.name)}, ${Math.round(moon.frac * 100)}% lit">${moonIcon(moon.frac, moon.waxing)}${Math.round(moon.frac * 100)}%</button>`);
  return `<div class="skystrip">${bits.join('')}</div>`;
}
