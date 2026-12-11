/* Hourly tab: a scrubbable temperature + rain-chance curve, then the hour-by-hour list. */
import { $, esc, store, clamp } from '../util.js';
import { state, localDateHour } from '../state.js';
import { consensusHourly } from '../wx/blend.js';
import { iconFor, codeLabel } from '../wx/codes.js';
import { T, P, fmt, hourLabel } from './format.js';
import { openHourlyDetail } from './detail.js';
import { refreshPager } from './app.js';

const detailAt = h => state.detail?.hourly?.get(h) || null;
const isNight = h => { const d = detailAt(h); if(d?.isDay != null) return !d.isDay; const hr = localDateHour(h).hour; return hr < 7 || hr >= 19; };

function smoothPath(pts){
  if(pts.length < 2) return '';
  let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  for(let i = 0; i < pts.length - 1; i++){
    const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6], c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
  }
  return d;
}

function graph(hours){
  const W = 1000, H = 176, top = 44, bottom = 128, barTop = 140, barBot = 168, n = hours.length;
  const temps = hours.map(h => +T(h.tempC)).filter(isFinite);
  if(!temps.length) return '';
  let lo = Math.min(...temps), hi = Math.max(...temps);
  if(hi - lo < 6){ const m = (hi + lo) / 2; lo = m - 3; hi = m + 3; }
  const x = i => n === 1 ? W / 2 : 8 + i * (W - 16) / (n - 1);
  const y = v => bottom - (v - lo) / (hi - lo) * (bottom - top);
  const pts = hours.map((h, i) => [x(i), y(+T(h.tempC))]);
  const line = smoothPath(pts);
  const area = `${line} L${x(n - 1)},${H - 40} L${x(0)},${H - 40} Z`;
  const bw = Math.max(2, (W - 16) / n * .62);
  const bars = hours.map((h, i) => { const p = clamp(h.precip ?? 0, 0, 100); if(p < 5) return ''; const bh = (barBot - barTop) * p / 100; return `<rect x="${(x(i) - bw / 2).toFixed(1)}" y="${(barBot - bh).toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" rx="1.5" class="hgbar"/>`; }).join('');
  /* day breaks + labels */
  const step = n <= 24 ? 3 : n <= 48 ? 6 : 12;
  let marks = '', labels = '';
  hours.forEach((h, i) => {
    const lh = localDateHour(h.epochH);
    if(lh.hour === 0 && i > 0){ marks += `<line x1="${x(i)}" x2="${x(i)}" y1="6" y2="${barBot}" class="hgday"/>`;
      labels += `<span class="hgdaylabel" style="left:${x(i) / W * 100}%">${esc(fmt('wd', { weekday: 'short' }).format(new Date(h.epochH * 3600000)))}</span>`; }
    if(i % step === 0) labels += `<span class="hgx" style="left:${x(i) / W * 100}%">${i === 0 ? 'Now' : esc(hourLabel(h.epochH))}</span>`;
  });
  const iHi = temps.indexOf(Math.max(...temps)), iLo = temps.indexOf(Math.min(...temps));
  const pin = (i, cls) => `<span class="hgpin ${cls}" style="left:${x(i) / W * 100}%;top:${y(temps[i]) / H * 100}%">${temps[i]}°</span>`;
  return `<div class="hgraph" tabindex="0" role="slider" aria-label="Temperature and rain chance by hour. Drag or use arrow keys." aria-valuemin="0" aria-valuemax="${n - 1}">
    <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
      <defs><linearGradient id="hgfill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--zest)" stop-opacity=".42"/><stop offset="1" stop-color="var(--zest)" stop-opacity="0"/></linearGradient></defs>
      ${marks}<path d="${area}" fill="url(#hgfill)"/><path d="${line}" class="hgline"/>${bars}
      <line x1="0" x2="${W}" y1="${barBot + .5}" y2="${barBot + .5}" class="hgbase"/>
    </svg>
    <div class="hglabels">${labels}${pin(iHi, 'hi')}${iLo !== iHi ? pin(iLo, 'lo') : ''}</div>
    <div class="hgscrub" aria-hidden="true"><i class="hgcursor"></i><i class="hgdot"></i><div class="hgtip"></div></div>
  </div>
  <div class="hglegend"><span><i class="lt"></i>Temperature</span><span><i class="lp"></i>Rain chance</span></div>`;
}

function wireGraph(root, hours){
  const g = $('.hgraph', root); if(!g) return;
  const W = 1000, H = 176, n = hours.length, temps = hours.map(h => +T(h.tempC));
  let lo = Math.min(...temps), hi = Math.max(...temps);
  if(hi - lo < 6){ const m = (hi + lo) / 2; lo = m - 3; hi = m + 3; }
  const x = i => n === 1 ? W / 2 : 8 + i * (W - 16) / (n - 1), y = v => 128 - (v - lo) / (hi - lo) * 84;
  const scrub = $('.hgscrub', g), cursor = $('.hgcursor', g), dot = $('.hgdot', g), tip = $('.hgtip', g);
  let cur = -1, raf = 0;
  const paint = i => {
    i = clamp(i, 0, n - 1); cur = i;
    const h = hours[i], px = x(i) / W * 100;
    scrub.classList.add('on');
    cursor.style.left = dot.style.left = px + '%'; dot.style.top = y(temps[i]) / H * 100 + '%';
    tip.style.left = clamp(px, 14, 86) + '%';
    tip.innerHTML = `<b>${i === 0 ? 'Now' : esc(fmt('wdh', { weekday: 'short', hour: 'numeric' }).format(new Date(h.epochH * 3600000)))}</b><span>${temps[i]}° · ${h.precip != null ? Math.round(h.precip) + '% rain' : codeLabel(h.code)}</span>`;
    g.setAttribute('aria-valuenow', String(i)); g.setAttribute('aria-valuetext', `${tip.textContent}`);
  };
  const at = e => { const r = g.getBoundingClientRect(); return Math.round(((e.clientX - r.left) / r.width * W - 8) / (W - 16) * (n - 1)); };
  const sched = i => { if(raf) cancelAnimationFrame(raf); raf = requestAnimationFrame(() => paint(i)); };
  let down = false;
  g.addEventListener('pointerdown', e => { down = true; g.setPointerCapture(e.pointerId); sched(at(e)); });
  g.addEventListener('pointermove', e => { if(down || e.pointerType === 'mouse') sched(at(e)); });
  const up = () => { down = false; };
  g.addEventListener('pointerup', up); g.addEventListener('pointercancel', up);
  g.addEventListener('pointerleave', e => { if(e.pointerType === 'mouse' && !down) scrub.classList.remove('on'); });
  g.addEventListener('keydown', e => {
    const k = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if(k){ e.preventDefault(); paint(cur < 0 ? 0 : cur + k); }
    if(e.key === 'Enter' && cur >= 0) openHourlyDetail(hours[cur].epochH);
  });
  g.addEventListener('dblclick', () => { if(cur >= 0) openHourlyDetail(hours[cur].epochH); });
}

export function renderHourly(root){
  const hours = consensusHourly(state.hourlyHours);
  let lastDate = '';
  const rows = hours.map((h, i) => {
    const d = new Date(h.epochH * 3600000), date = localDateHour(h.epochH).date, det = detailAt(h.epochH);
    const head = date !== lastDate ? `<div class="hourday">${i === 0 ? 'Today' : esc(fmt('wmd', { weekday: 'long', month: 'short', day: 'numeric' }).format(d))}</div>` : '';
    lastDate = date;
    const pop = h.precip != null ? Math.round(h.precip) : null, amt = det?.precipMm;
    return `${head}<button class="hourrow${i === 0 ? ' now' : ''}" data-hour="${h.epochH}">
      <span class="hourtime">${i === 0 ? 'Now' : esc(hourLabel(h.epochH))}</span>
      <span class="houricon">${iconFor(h.code, 30, isNight(h.epochH))}</span>
      <span class="hourtemp">${T(h.tempC)}°</span>
      <span class="hourfeel">${det?.feelsC != null ? `feels ${T(det.feelsC)}°` : esc(codeLabel(h.code))}</span>
      <span class="hourprecip">${pop != null && pop >= 5 ? `<b>${pop}%</b>` : ''}${amt != null && amt > .02 ? `<small>${P(amt)}</small>` : ''}</span>
    </button>`;
  }).join('');
  const counts = hours.map(h => h.count);
  root.innerHTML = `<div class="viewhead"><div><h2>Hourly</h2><p>Drag the curve, or tap an hour for the full squeeze.</p></div>
      <div class="segmented hrange" role="radiogroup" aria-label="Hourly range">${[24, 48, 72].map(n => `<button type="button" role="radio" data-hours="${n}" aria-checked="${state.hourlyHours === n}">${n}h</button>`).join('')}</div></div>
    ${graph(hours)}
    <div class="hourlist">${rows}</div>
    <p class="note">Each hour averages ${counts.length ? Math.min(...counts) : 0}–${counts.length ? Math.max(...counts) : 0} models. A rogue source gets dropped automatically before the squeeze.</p>`;
  wireGraph(root, hours);
  root.onclick = e => {
    const r = e.target.closest('[data-hours]');
    if(r){ state.hourlyHours = +r.dataset.hours; store.set('lemons.hourlyHours', state.hourlyHours); renderHourly(root); refreshPager(); return; }
    const b = e.target.closest('[data-hour]');
    if(b) openHourlyDetail(+b.dataset.hour);
  };
}
