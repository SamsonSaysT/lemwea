/* Same-date history: every year back to 1940 from ERA5 (via Open-Meteo's archive).
   20-year chunks are cached + shared in flight, so flipping Oct 1 → Oct 2 reuses the same download. */
import { $, $$, esc, avg, fetchJSON, boundedMapSet, deviceHints } from '../util.js';
import { state } from '../state.js';
import { iconFor, codeLabel } from '../wx/codes.js';
import { T, P, SNOW } from './format.js';
import { cToF } from '../util.js';

const FIRST_YEAR = 1940, PAGE = 20, CW = 1000;
const chunkCache = new Map(), inflight = new Map();
const CACHE_LIMIT = deviceHints.constrainedMemory ? 6 : 10;
let seqId = 0;
let modes = { temp: 'bar', rain: 'line' }, picked = { temp: null, rain: null };

const tVal = c => c == null ? null : (state.unit === 'F' ? cToF(c) : c);
const rVal = mm => mm == null ? null : (state.unit === 'F' ? mm / 25.4 : mm);
const rUnit = () => state.unit === 'F' ? 'in' : 'mm';
const tUnit = () => `°${state.unit}`;
const dateLabel = ds => new Date(ds + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const noYear = s => s.replace(/,?\s*\d{4}$/, '');

const initialEnd = date => Math.max(FIRST_YEAR, Math.min(+date.slice(0, 4) - 1, new Date().getFullYear()));
const archiveEnd = endYear => { const safe = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10), nominal = `${endYear}-12-31`; return nominal < safe ? nominal : safe; };

async function chunk(endYear){
  const b = { start: Math.max(FIRST_YEAR, endYear - PAGE + 1), end: endYear };
  const key = `${(+state.loc.lat).toFixed(3)},${(+state.loc.lon).toFixed(3)}:${b.start}-${b.end}`;
  if(chunkCache.has(key)){ const v = chunkCache.get(key); chunkCache.delete(key); chunkCache.set(key, v); return v; }
  if(inflight.has(key)) return inflight.get(key);
  const task = (async () => {
    const url = `https://archive-api.open-meteo.com/v1/archive?latitude=${state.loc.lat}&longitude=${state.loc.lon}&start_date=${b.start}-01-01&end_date=${archiveEnd(b.end)}&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,rain_sum,snowfall_sum&timezone=auto&models=era5`;
    let err;
    for(let i = 0; i < 3; i++){
      try{
        const d = await fetchJSON(url, {}, 32000);
        if(!d.daily?.time?.length) throw new Error('empty');
        const idx = new Map();
        d.daily.time.forEach((ds, j) => { const k = ds.slice(5); (idx.get(k) || idx.set(k, []).get(k)).push(j); });
        d._idx = idx;
        boundedMapSet(chunkCache, key, d, CACHE_LIMIT);
        return d;
      }catch(e){ err = e; if(i < 2) await new Promise(r => setTimeout(r, 350 * (i + 1))); }
    }
    throw err;
  })();
  inflight.set(key, task);
  try{ return await task; } finally{ inflight.delete(key); }
}
async function allHistory(date){
  const md = date.slice(5), end0 = initialEnd(date);
  const key = `all:${(+state.loc.lat).toFixed(3)},${(+state.loc.lon).toFixed(3)}:${md}:${end0}`;
  if(state.historyCache[key]) return state.historyCache[key];
  const ends = []; for(let e = end0; e >= FIRST_YEAR; e -= PAGE) ends.push(e);
  const pages = new Array(ends.length); let cursor = 0;
  const conc = deviceHints.saveData || deviceHints.slowNetwork ? 1 : deviceHints.constrainedMemory ? 2 : 3;
  await Promise.all(Array.from({ length: Math.min(conc, ends.length) }, async () => {
    while(cursor < ends.length){
      const i = cursor++;
      try{
        const d = await chunk(ends[i]), dd = d.daily;
        pages[i] = (d._idx.get(md) || []).map(j => ({ date: dd.time[j], year: +dd.time[j].slice(0, 4), code: dd.weather_code?.[j] ?? null,
          hiC: dd.temperature_2m_max?.[j] ?? null, loC: dd.temperature_2m_min?.[j] ?? null, rainMm: dd.rain_sum?.[j] ?? null, snowCm: dd.snowfall_sum?.[j] ?? null }));
      }catch(e){ pages[i] = null; }
    }
  }));
  const byYear = new Map();
  pages.filter(Boolean).flat().forEach(r => { if(!byYear.has(r.year)) byYear.set(r.year, r); });
  const rows = [...byYear.values()].sort((a, b) => a.year - b.year);
  if(!rows.length) return null;
  return state.historyCache[key] = { rows, first: rows[0].year, last: rows[rows.length - 1].year, partial: pages.some(p => !p) };
}

/* ---------- charts ---------- */
function niceTicks(min, max, target = 6){
  if(min === max){ min -= 1; max += 1; }
  const raw = (max - min) / Math.max(2, target - 1), p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map(v => v * p).reduce((b, v) => Math.abs(v - raw) < Math.abs(b - raw) ? v : b);
  const lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step, out = [];
  for(let v = lo, n = 0; v <= hi + step * .1 && n < 12; v += step, n++) out.push(+v.toFixed(6));
  return out.length >= 2 ? out : [lo, hi];
}
const pts = (kind, rows) => kind === 'temp' ? rows.filter(r => r.hiC != null || r.loC != null) : rows.filter(r => r.rainMm != null);

function chartBody(kind, rows){
  const p = pts(kind, rows), mode = modes[kind];
  if(!p.length) return `<div class="hempty">${kind === 'temp' ? 'No temperature record came back for this date.' : 'Rainfall wasn’t available for this date.'}</div>`;
  const H = kind === 'temp' ? 230 : 210, T0 = 14, B = 34, PX = 10, ih = H - T0 - B;
  let min, max, ticks;
  if(kind === 'temp'){
    const v = p.flatMap(r => [tVal(r.hiC), tVal(r.loC)]).filter(x => x != null);
    const pad = Math.max(3, (Math.max(...v) - Math.min(...v)) * .08);
    ticks = niceTicks(Math.min(...v) - pad, Math.max(...v) + pad, 7);
  }else{
    const mx = Math.max(0, ...p.map(r => rVal(r.rainMm)));
    ticks = niceTicks(0, Math.max(mx * 1.08, state.unit === 'F' ? .1 : 2), 6).filter(v => v >= 0);
  }
  min = ticks[0]; max = ticks[ticks.length - 1];
  const x = i => p.length === 1 ? CW / 2 : PX + i * (CW - PX * 2) / (p.length - 1), y = v => T0 + (max - v) * ih / (max - min || 1);
  const fmtT = v => `${Number.isInteger(v) ? v : v.toFixed(1)}`;
  const fmtR = v => v.toFixed(state.unit === 'F' ? (v < 1 ? 2 : 1) : (v < 10 ? 1 : 0));
  const grid = ticks.map(v => `<line class="hgrid" x1="0" x2="${CW}" y1="${y(v)}" y2="${y(v)}"/>`).join('');
  const axis = ticks.map(v => `<text x="40" y="${y(v) + 4}" text-anchor="end">${kind === 'temp' ? fmtT(v) : fmtR(v)}</text>`).join('');
  const path = k => { let s = false; return p.map((r, i) => { const v = k === 'rain' ? rVal(r.rainMm) : tVal(r[k]); if(v == null) return ''; const c = s ? 'L' : 'M'; s = true; return `${c}${x(i).toFixed(1)},${y(v).toFixed(1)}`; }).join(' '); };
  let marks = '';
  if(kind === 'temp'){
    if(mode === 'bar'){
      const sp = p.length > 1 ? (CW - PX * 2) / (p.length - 1) : 26, bw = Math.max(1.4, Math.min(7.5, sp * .28)), base = y(min);
      marks = p.map((r, i) => { const hi = tVal(r.hiC), lo = tVal(r.loC), cx = x(i);
        return (hi == null ? '' : `<rect class="hbar hi" x="${cx - bw - .7}" y="${y(hi)}" width="${bw}" height="${Math.max(1, base - y(hi))}" rx="1"/>`) + (lo == null ? '' : `<rect class="hbar lo" x="${cx + .7}" y="${y(lo)}" width="${bw}" height="${Math.max(1, base - y(lo))}" rx="1"/>`); }).join('');
    }else if(mode === 'area'){
      const v = p.map((r, i) => ({ i, hi: tVal(r.hiC), lo: tVal(r.loC) })).filter(r => r.hi != null && r.lo != null);
      marks = (v.length > 1 ? `<path class="harea" d="M${v.map(r => `${x(r.i)},${y(r.hi)}`).join(' L')} L${[...v].reverse().map(r => `${x(r.i)},${y(r.lo)}`).join(' L')} Z"/>` : '') + `<path class="hline hi" d="${path('hiC')}"/><path class="hline lo" d="${path('loC')}"/>`;
    }else marks = `<path class="hline hi" d="${path('hiC')}"/><path class="hline lo" d="${path('loC')}"/>`;
  }else{
    if(mode === 'bar'){
      const sp = p.length > 1 ? (CW - PX * 2) / (p.length - 1) : 24, bw = Math.max(1.7, Math.min(9, sp * .54)), base = y(0);
      marks = p.map((r, i) => { const yy = y(rVal(r.rainMm)); return `<rect class="hbar rain" x="${x(i) - bw / 2}" y="${yy}" width="${bw}" height="${Math.max(1, base - yy)}" rx="1"/>`; }).join('');
    }else if(mode === 'area') marks = `<path class="harea rain" d="M${x(0)},${y(0)} L${p.map((r, i) => `${x(i)},${y(rVal(r.rainMm))}`).join(' L')} L${x(p.length - 1)},${y(0)} Z"/><path class="hline rain" d="${path('rain')}"/>`;
    else marks = `<path class="hline rain" d="${path('rain')}"/>`;
  }
  const every = Math.max(1, Math.ceil((p.length - 1) / 7));
  const xl = p.map((r, i) => (i === 0 || i === p.length - 1 || i % every === 0) && !(i !== p.length - 1 && p.length - 1 - i < every * .8) ? `<span class="hx${i === 0 ? ' first' : i === p.length - 1 ? ' last' : ''}" style="left:${x(i) / CW * 100}%">${r.year}</span>` : '').join('');
  return `<div class="hframe"><svg class="hyaxis" viewBox="0 0 46 ${H}" style="height:${H}px" aria-hidden="true">${axis}</svg>
    <div class="hplot" data-kind="${kind}" data-h="${H}" data-t0="${T0}" data-b="${H - B}" data-min="${min}" data-max="${max}" tabindex="0" role="slider" aria-valuemin="${p[0].year}" aria-valuemax="${p[p.length - 1].year}" aria-label="${kind === 'temp' ? 'Temperature' : 'Rainfall'} by year. Drag to inspect any year.">
      <svg viewBox="0 0 ${CW} ${H}" preserveAspectRatio="none" style="height:${H}px" aria-hidden="true">${grid}<line class="hbase" x1="0" x2="${CW}" y1="${H - B}" y2="${H - B}"/>${marks}</svg>
      <div class="hxl">${xl}</div>
      <div class="hscrub"><i class="hcur"></i>${kind === 'temp' ? '<i class="hdot hi"></i><i class="hdot lo"></i>' : '<i class="hdot rain"></i>'}<div class="htip"><b></b><span></span></div></div>
    </div></div>`;
}
function chart(kind, rows){
  const n = pts(kind, rows).length;
  return `<section class="hchart" data-shell="${kind}"><div class="hchead"><div><h3>${kind === 'temp' ? 'Temperature' : 'Rainfall'}</h3><p>${kind === 'temp' ? tUnit() : rUnit()} · ${n} records</p></div>
    <div class="hchartmodes segmented" role="radiogroup" aria-label="Chart type">${['line', 'bar', 'area'].map(m => `<button type="button" role="radio" data-kind="${kind}" data-mode="${m}" aria-checked="${modes[kind] === m}">${m[0].toUpperCase() + m.slice(1)}</button>`).join('')}</div></div>
    ${kind === 'temp' ? '<div class="hlegend"><span><i class="hi"></i>High</span><span><i class="lo"></i>Low</span></div>' : ''}
    <div class="hcbody">${chartBody(kind, rows)}</div></section>`;
}
function wireScrub(kind, rows, shell){
  const plot = $('.hplot', shell); if(!plot) return;
  const p = pts(kind, rows), H = +plot.dataset.h, t0 = +plot.dataset.t0, b = +plot.dataset.b, min = +plot.dataset.min, max = +plot.dataset.max;
  const sc = $('.hscrub', plot), cur = $('.hcur', sc), tip = $('.htip', sc);
  const xf = i => p.length === 1 ? 50 : (10 + i * (CW - 20) / (p.length - 1)) / CW * 100, yf = v => (t0 + (max - v) * (b - t0) / (max - min || 1)) / H * 100;
  const dot = (cls, v, xp) => { const d = $(`.hdot.${cls}`, sc); if(!d) return; if(v == null){ d.hidden = true; return; } d.hidden = false; d.style.left = xp + '%'; d.style.top = yf(v) + '%'; };
  let raf = 0, down = false, rect = null;
  const paint = i => {
    i = Math.max(0, Math.min(p.length - 1, i)); const r = p[i], xp = xf(i);
    sc.classList.add('on'); cur.style.left = xp + '%'; tip.style.left = Math.max(16, Math.min(84, xp)) + '%';
    $('b', tip).textContent = dateLabel(r.date);
    if(kind === 'temp'){ const hi = tVal(r.hiC), lo = tVal(r.loC); dot('hi', hi, xp); dot('lo', lo, xp);
      $('span', tip).textContent = [hi != null ? `High ${Math.round(hi)}°` : '', lo != null ? `Low ${Math.round(lo)}°` : ''].filter(Boolean).join(' · '); }
    else { const v = rVal(r.rainMm); dot('rain', v, xp); $('span', tip).textContent = `Rain ${P(r.rainMm)}`; }
    picked[kind] = r.year; plot.setAttribute('aria-valuenow', String(r.year)); plot.setAttribute('aria-valuetext', `${tip.textContent}`);
  };
  const idx = e => { const rc = rect || plot.getBoundingClientRect(); const f = Math.max(0, Math.min(1, (e.clientX - rc.left) / rc.width)); return Math.round((f * CW - 10) / (CW - 20) * (p.length - 1)); };
  const sched = i => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => paint(i)); };
  plot.addEventListener('pointerdown', e => { down = true; rect = plot.getBoundingClientRect(); plot.setPointerCapture(e.pointerId); sched(idx(e)); });
  plot.addEventListener('pointermove', e => { if(down || e.pointerType === 'mouse') sched(idx(e)); });
  const up = () => { down = false; rect = null; };
  plot.addEventListener('pointerup', up); plot.addEventListener('pointercancel', up);
  plot.addEventListener('keydown', e => {
    const k = { ArrowLeft: -1, ArrowRight: 1, Home: -1e9, End: 1e9 }[e.key]; if(k == null) return;
    e.preventDefault(); const c = Math.max(0, p.findIndex(r => r.year === picked[kind])); paint(Math.abs(k) > 1 ? (k < 0 ? 0 : p.length - 1) : c + k);
  });
  plot._clear = () => { sc.classList.remove('on'); picked[kind] = null; };
  if(picked[kind] != null){ const i = p.findIndex(r => r.year === picked[kind]); if(i >= 0) requestAnimationFrame(() => paint(i)); }
}

function skeleton(){
  return `<div class="hskel" aria-busy="true" aria-label="Loading weather history"><i class="w"></i><i></i><i class="c"></i><i class="s"></i><i class="r"></i><i class="r"></i><p>Gathering every ${'same-date'} record since 1940…</p></div>`;
}

export async function renderHistory(el, date, day, onResize, detailEl){
  const mine = ++seqId;
  modes = { temp: 'bar', rain: 'line' }; picked = { temp: null, rain: null };
  el.innerHTML = skeleton(); onResize?.();
  const arc = await allHistory(date);
  if(mine !== seqId || !el.isConnected) return;
  if(!arc){
    el.innerHTML = `<div class="msg small"><h2>History didn’t come back.</h2><p>Check the connection, then <button class="linkish" id="hretry">try again</button>.</p></div>`;
    $('#hretry', el).addEventListener('click', () => renderHistory(el, date, day, onResize, detailEl)); onResize?.(); return;
  }
  const rows = arc.rows, newest = [...rows].sort((a, b) => b.year - a.year), recent = newest.slice(0, 10);
  const exact = rows.find(r => r.year === initialEnd(date)), lastRow = exact || newest[0];
  el.innerHTML = `<div class="htable">
      <div class="hthead"><span></span><b>High</b><b>Low</b></div>
      <div><span>This forecast</span><b>${T(day.hiC)}°</b><b>${T(day.loC)}°</b></div>
      ${recent.length ? `<div><span>Last ${recent.length} years, average</span><b>${T(avg(recent.map(r => r.hiC)))}°</b><b>${T(avg(recent.map(r => r.loC)))}°</b></div>` : ''}
      ${lastRow ? `<div><span>${exact ? 'Last year on this date' : `Most recent · ${lastRow.year}`}</span><b>${T(lastRow.hiC)}°</b><b>${T(lastRow.loC)}°</b></div>` : ''}
    </div>
    <div class="harchive"><div class="hintro"><h2>Every ${esc(noYear(dateLabel(rows[0].date)))} since ${arc.first}</h2><p>${rows.length} records · ${arc.first}–${arc.last}${arc.partial ? ' · a few archive slices didn’t load' : ''}</p></div>
      ${chart('temp', rows)}${chart('rain', rows)}
      <section class="hyears"><div class="hyhead"><span>Year</span><span>Weather</span><b>High</b><b>Low</b><b>Rain</b></div>
        ${newest.map(r => `<div class="hyrow"><strong>${r.year}</strong><span class="hwx">${iconFor(r.code, 24)}<span>${esc(codeLabel(r.code))}${r.snowCm > 0 ? `<small>${esc(SNOW(r.snowCm))} snow</small>` : ''}</span></span><b>${r.hiC != null ? T(r.hiC) + '°' : '—'}</b><b>${r.loC != null ? T(r.loC) + '°' : '—'}</b><b>${r.rainMm != null ? P(r.rainMm) : '—'}</b></div>`).join('')}
      </section></div>
    <p class="note">ERA5 reanalysis for this exact calendar date — a consistent gridded reconstruction, not an official station log. Missing years are simply left out.</p>`;
  for(const kind of ['temp', 'rain']) wireScrub(kind, rows, $(`[data-shell="${kind}"]`, el));
  el.addEventListener('click', e => {
    const b = e.target.closest('[data-mode]'); if(!b) return;
    const kind = b.dataset.kind; modes[kind] = b.dataset.mode;
    const shell = $(`[data-shell="${kind}"]`, el);
    $$('[data-mode]', shell).forEach(x => x.setAttribute('aria-checked', String(x === b)));
    $('.hcbody', shell).innerHTML = chartBody(kind, rows); wireScrub(kind, rows, shell);
  });
  if(detailEl){
    const outside = e => $$('.hplot', el).forEach(p => { if(!p.contains(e.target)) p._clear?.(); });
    detailEl.addEventListener('pointerdown', outside, true);
    (detailEl._cleanup ||= []).push(() => detailEl.removeEventListener('pointerdown', outside, true));
  }
  onResize?.();
}
