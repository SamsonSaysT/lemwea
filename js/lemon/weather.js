/* What the weather does around the flat lemon. Every effect is a few flat shapes in the same
   ink-outline style as the weather glyphs, moved by CSS (css/lemons.css, "lemon weather").
   No background: everything sits straight on the page.
   Coordinates are the lemon.js viewBox, 360×242. */
import { isSnow } from '../wx/codes.js';

/* the lemon's place in the scene, and where its top and bottom edges are at a given x */
export const BOX = { cx: 180, cy: 158, k: .42, ground: 220 };
const EDGE = (() => {
  const P = [[200, 60], [120, 60], [46, 110], [24, 170]], out = [];
  for(let i = 0; i <= 40; i++){ const t = i / 40, u = 1 - t, b = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]; out.push([0, 1].map(a => P.reduce((s, p, j) => s + p[a] * b[j], 0))); }
  return out;                                    // left half of the top edge, from the middle outward, in art units
})();
function edgeArt(x){
  const m = x > 200 ? 400 - x : x;
  for(let i = 1; i < EDGE.length; i++) if(m >= EDGE[i][0]){ const [x1, y1] = EDGE[i - 1], [x0, y0] = EDGE[i]; return y0 + (y1 - y0) * (m - x0) / (x1 - x0 || 1); }
  return null;                                   // past the shoulders
}
const topAt = x => { const y = edgeArt(200 + (x - BOX.cx) / BOX.k); return y == null ? null : BOX.cy + (y - 200) * BOX.k; };

/* same scatter every time, so a refresh doesn't reshuffle the sky */
function scatter(seed){ let s = seed; return (a = 0, b = 1) => { s = (s * 16807) % 2147483647; return a + (b - a) * (s / 2147483647); }; }
const n1 = v => +v.toFixed(1), n2 = v => +v.toFixed(2);
const t = (dur, delay) => `animation-duration:${n2(dur)}s;animation-delay:${n2(-delay)}s`;

/* ---------- pieces ---------- */
const CLOUD = 'M13 35h22.5a7.5 7.5 0 0 0 1.2-14.9A10.2 10.2 0 0 0 17 18.3 7.5 7.5 0 0 0 13 35Z';
const cloud = (x, y, k, dur, delay, cls = '') => `<g class="lw-drift ${cls}" style="${t(dur, delay)}"><path class="lw-cloud" transform="translate(${x} ${y}) scale(${k})" stroke-width="${n2(3 / k)}" d="${CLOUD}"/></g>`;
const bank = cls => cloud(66, -16, 1.75, 9, 2, cls) + cloud(202, -15, 1.7, 11, 6, cls) + cloud(121, -26, 2.25, 13, 4, cls);

function rays(){
  let h = '';
  const N = 16;
  for(let i = 0; i < N; i++){
    const a = (i + .5) / N * Math.PI * 2, x = Math.sin(a), y = -Math.cos(a), nx = x / 100, ny = y / 76, nl = Math.hypot(nx, ny), len = i % 2 ? 13 : 19;
    const px = BOX.cx + x * 103, py = BOX.cy + y * 79, deg = Math.atan2(nx, -ny) * 180 / Math.PI;
    h += `<g transform="translate(${n1(px)} ${n1(py)}) rotate(${n1(deg)})"><rect class="lw-ray" style="${t(3.2, 3.2 - i / N * 3.2 + (nl ? 0 : 0))}" x="-3.6" y="${-len}" width="7.2" height="${len}" rx="3.6"/></g>`;
  }
  return h;
}
const STAR = 'M0-8C.9-2.2 2.2-.9 8 0 2.2.9.9 2.2 0 8-.9 2.2-2.2.9-8 0-2.2-.9-.9-2.2 0-8Z';
function night(clouds){
  const spots = clouds ? [[132, 28, 1.2], [322, 110, 1.3], [34, 146, 1]] : [[66, 52, 1.6], [38, 128, 1.05], [128, 20, 1.1], [328, 134, 1.35], [212, 34, .9], [312, 200, .9]];
  return spots.map(([x, y, k], i) => `<g transform="translate(${x} ${y}) scale(${k})"><path class="lw-star" style="${t(2.6 + i % 3 * .7, i * .9)}" d="${STAR}"/></g>`).join('')
    + `<g class="lw-moon"><path transform="translate(${clouds ? 222 : 246} ${clouds ? -8 : 2}) scale(1.75)" stroke-width="1.7" d="M27.4 6.2A11 11 0 1 0 36 24.8 12.3 12.3 0 0 1 27.4 6.2Z"/></g>`;
}
/* rain falls from the clouds and lands: on the lemon if it's under them, else on the ground */
function rain({ n, len, dur, w, slant, seed }){
  const r = scatter(seed); let back = '', front = '';
  for(let i = 0; i < n; i++){
    const x = 72 + (i + r(.1, .9)) * 212 / n + slant * .55, hit = topAt(x), behind = hit != null && i % 3 === 0, y = behind || hit == null ? BOX.ground + r(-7, 5) : hit - 1;
    const d = dur * r(.85, 1.2), at = r(0, d), dy = y - 26, dx = slant * dy / 180, a = Math.atan2(dx, dy) * 180 / Math.PI;
    const g = `<g transform="translate(${n1(x)} ${n1(y)})"><g class="lw-fall" style="--dx:${n1(-dx)}px;--dy:${n1(-dy)}px;${t(d, at)}"><path class="lw-drop" stroke-width="${w}" transform="rotate(${n1(-a)})" d="M0 ${-len}V0"/></g>`
      + (behind ? '' : `<path class="lw-splash" style="${t(d, at)}" d="M-4-3Q-6-8-10-9M4-3Q6-8 10-9M0-5v-4"/>`) + `</g>`;
    if(behind) back += g; else front += g;
  }
  return { back, front };
}
/* beads of water (or sweat) rolling down the peel. Kept to one side: a pair of them looks like eyes */
const BEAD = 'M0-7C3-2.6 4.6-.4 4.6 2.2A4.6 4.6 0 0 1-4.6 2.2C-4.6-.4-3-2.6 0-7Z';
const beads = list => list.map(([x, y, roll, dur, delay]) => `<g transform="translate(${x} ${y})"><path class="lw-bead" style="--roll:${roll}px;${t(dur, delay)}" d="${BEAD}"/></g>`).join('');

function snow({ n, seed, slant }){
  const r = scatter(seed); let back = '', front = '';
  for(let i = 0; i < n; i++){
    const x = 66 + (i + r(.1, .9)) * 224 / n + slant * .55, hit = topAt(x), behind = hit != null && i % 2 === 0, y = behind || hit == null ? BOX.ground + r(-8, 4) : hit - 9, s = r(.7, 1.25), d = r(4.2, 6.8), dy = y - 26;
    const g = `<g transform="translate(${n1(x)} ${n1(y)})"><g class="lw-snowfall" style="--dx:${n1(-slant * dy / 180)}px;--dy:${n1(-dy)}px;${t(d, r(0, d))}"><g class="lw-sway" style="${t(r(2, 3.2), r(0, 3))}"><path class="lw-flake" transform="scale(${n2(s)})" d="M0-5.5V5.5M-4.8-2.8 4.8 2.8M-4.8 2.8 4.8-2.8"/></g></g></g>`;
    if(behind) back += g; else front += g;
  }
  return { back, front };
}
/* snow settled along the top of the lemon (art units: drawn inside the lemon, under the leaf) */
function snowcap(){
  const A = 62, B = 338, up = [], low = [];
  for(let i = 0; i <= 24; i++){
    const u = i / 24, x = A + (B - A) * u, y = edgeArt(x), h = Math.sin(Math.PI * u);
    up.push([x, y - 7 - 21 * Math.pow(h, .55)]);
    low.push([x, y + 10 * Math.pow(h, .4) + 13 * h * (1 + Math.sin(u * 20.5 + .6))]);
  }
  const line = p => p.map((q, i) => { if(!i) return ''; const a = p[i - 1]; return `Q${n1(a[0])} ${n1(a[1])} ${n1((a[0] + q[0]) / 2)} ${n1((a[1] + q[1]) / 2)}`; }).join('');
  low.reverse();
  return `<path class="lw-cap" d="M${n1(up[0][0])} ${n1(up[0][1])}${line(up)}L${n1(low[0][0])} ${n1(low[0][1])}${line(low)}Z"/>`;
}
/* icicles along the underside (art units) */
function icicles(){
  return [[96, 34], [132, 56], [170, 38], [212, 60], [252, 40], [292, 52]].map(([x, l]) => { const y = 400 - edgeArt(x) - 5; return `<path class="lw-ice" d="M${x - 16} ${n1(y - 14)}H${x + 16}L${x} ${n1(y + l)}Z"/>`; }).join('');
}
const FOGROWS = [[126, 74, 236, 9, 3], [149, 40, 246, 12, 8], [172, 78, 252, 10, 1], [195, 58, 226, 13, 5]];
const fog = () => FOGROWS.map(([y, x, w, dur, delay], i) => `<g class="lw-slide${i % 2 ? ' rev' : ''}" style="${t(dur, delay)}"><path class="lw-foggap" d="M${x} ${y}h${w}"/><path class="lw-fogline" d="M${x} ${y}h${w}"/></g>`).join('');

const BOLT = (x, y, k) => `transform="translate(${x} ${y}) scale(${k})"`;
/* one strike to the ground beside it, one on the lemon itself; both clocks are the same 6.4s loop */
const lightning = () => ({
  back: `<path class="lw-bolt side" ${BOLT(58, 34, 1.06)} stroke-width="3" d="M22 0 2 74h17L4 172 44 54H25L44 0Z"/>`,
  front: `<path class="lw-bolt hit" ${BOLT(212, 30, 1.24)} stroke-width="2.4" d="M20 0 4 32h13L6 64 38 24H24L38 0Z"/><g class="lw-sparks" transform="translate(219 113)"><path d="M-10-6-19-12M-13 3-24 3M12-5 21-11M14 4 25 5M-3-11-6-20"/></g>`
});
const gusts = () => [[20, 88, 0], [2, 142, 1.1], [30, 206, 2.1]].map(([x, y, d]) => `<path class="lw-gust" pathLength="100" style="animation-delay:${-d}s" d="M${x} ${y}h286q22 0 22-13t-12-12-9 9"/>`).join('');

/* ---------- the forecast → which pieces ---------- */
/* w: { code, night, tempC, windKmh } or null for a plain lemon */
export function lemonWeather(w){
  const out = { cls: '', back: '', front: '', under: '', on: '', lift: 22 };   // under/on: in the lemon's own drawing, below the peel / above it
  if(!w || w.code == null) return out;
  const c = w.code, wind = w.windKmh || 0, slant = Math.min(70, wind * 1.5), cls = [];
  const add = p => { out.back += p.back || ''; out.front += p.front || ''; };
  if(c <= 2){
    if(w.night){ out.back += night(c === 2); cls.push('lw-asleep'); }
    else out.back += rays();
    if(w.night) out.lift = 8;
    if(c === 2){ out.back += cloud(26, 6, 1.9, 12, 3); out.front += cloud(214, 132, 2.3, 10, 5); }
    if(!w.night && w.tempC >= 32) out.front += beads([[214, 122, 44, 3.6, 0], [240, 142, 28, 4.7, 2.6], [190, 116, 22, 5.6, 4.6]]);
  }else if(c === 3){
    out.lift = 8;
    out.back += cloud(20, 6, 2.5, 13, 3) + cloud(226, -6, 2.2, 16, 9);
    out.front += cloud(212, 128, 2.6, 12, 5) + cloud(28, 144, 2, 14, 10);
  }else if(c === 45 || c === 48) out.front += fog();
  else if(isSnow(c)){
    out.lift = 0;                                  // clouds overhead need the room
    const heavy = c === 75 || c === 86;
    add(snow({ n: heavy ? 26 : 16, seed: 77, slant })); out.front += bank(); out.on += snowcap(); cls.push('lw-snowy');
  }else if(c >= 51){
    out.lift = 0;
    const storm = c >= 95, drizzle = c <= 57, heavy = c === 65 || c === 82 || c === 67 || storm, icy = c === 56 || c === 57 || c === 66 || c === 67;
    add(rain(drizzle ? { n: 11, len: 6, dur: 1.5, w: 2.4, slant: slant * .7, seed: 31 } : heavy ? { n: 26, len: 17, dur: .72, w: 3, slant, seed: 53 } : { n: 18, len: 12, dur: .95, w: 3, slant, seed: 41 }));
    if(storm){ add(lightning()); cls.push('lw-storm'); }
    out.front += bank(storm ? 'dark' : '');
    if(icy) out.under += icicles(); else if(!drizzle) out.front += beads([[228, 134, 42, 3.8, 1]]);
  }
  if(wind >= 35){ out.back += gusts(); cls.push('lw-windy'); }
  out.cls = cls.join(' ');
  return out;
}
