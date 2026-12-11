/* LEMONS. — tiny shared helpers. No imports here on purpose (keeps module cycles impossible). */

export const $ = (s, root = document) => root.querySelector(s);
export const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const ESC_HTML = { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' };
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ESC_HTML[c]);
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const isNum = x => typeof x === 'number' && isFinite(x);

/* Bounded LRU-ish caches so a long-lived PWA never slowly piles up memory. */
export function boundedMapSet(map, key, value, limit){
  if(map.has(key)) map.delete(key);
  map.set(key, value);
  while(map.size > limit) map.delete(map.keys().next().value);
  return value;
}
const fmtCache = new Map();
export function dateFormatter(key, locale, options){
  const k = `${key}|${locale}|${options?.timeZone || ''}`;
  return fmtCache.get(k) || boundedMapSet(fmtCache, k, new Intl.DateTimeFormat(locale, options), 48);
}

export const store = {
  get(k, fallback = null){ try{ const v = JSON.parse(localStorage.getItem(k)); return v ?? fallback; }catch(e){ return fallback; } },
  set(k, v){ try{ localStorage.setItem(k, JSON.stringify(v)); }catch(e){} }
};

export function fetchJSON(url, opts = {}, timeout = 12000){
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeout);
  return fetch(url, { ...opts, signal: ctl.signal })
    .then(r => { if(!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .finally(() => clearTimeout(t));
}

export const cToF = c => c * 9 / 5 + 32;
export const kmhToMph = k => k * 0.621371;

const conn = navigator.connection || null;
export const deviceHints = {
  constrainedMemory: typeof navigator.deviceMemory === 'number' && navigator.deviceMemory <= 4,
  constrainedCpu: typeof navigator.hardwareConcurrency === 'number' && navigator.hardwareConcurrency <= 4,
  saveData: !!conn?.saveData,
  slowNetwork: /(^|-)2g$/.test(conn?.effectiveType || '')
};
export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- robust statistics (unchanged blend math) ---------- */
export function avg(arr){
  let sum = 0, n = 0;
  for(const x of arr) if(isNum(x)){ sum += x; n++; }
  return n ? sum / n : null;
}
export function median(arr){
  const v = [];
  for(const x of arr) if(isNum(x)) v.push(x);
  if(!v.length) return null;
  v.sort((a, b) => a - b);
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}
/* Weather models occasionally throw a single absurd value. Median/MAD gate with a
   humane minimum band, then average only the core cluster. */
export function robustSelect(items, valueFn, minBandC = 2.8){
  const valid = [];
  for(const item of items){ const value = valueFn(item); if(isNum(value)) valid.push({ item, value }); }
  if(valid.length < 4) return { kept: valid.map(x => x.item), omitted: [], median: median(valid.map(x => x.value)), bandC: Infinity };
  const med = median(valid.map(x => x.value));
  const mad = median(valid.map(x => Math.abs(x.value - med))) || 0;
  const bandC = Math.max(minBandC, mad * 1.4826 * 2.8);
  let kept = valid.filter(x => Math.abs(x.value - med) <= bandC);
  /* never let a weirdly tight MAD throw away a big chunk of otherwise coherent models */
  const floor = Math.max(3, Math.ceil(valid.length * .67));
  if(kept.length < floor) kept = [...valid].sort((a, b) => Math.abs(a.value - med) - Math.abs(b.value - med)).slice(0, floor);
  const keep = new Set(kept.map(x => x.item));
  return { kept: kept.map(x => x.item), omitted: valid.filter(x => !keep.has(x.item)).map(x => x.item), median: med, bandC };
}
export function robustAvg(values, minBand = 0){
  const items = [];
  for(const value of values) if(isNum(value)) items.push({ value });
  if(!items.length) return null;
  const sel = robustSelect(items, x => x.value, minBand);
  return sel.kept.reduce((s, x) => s + x.value, 0) / sel.kept.length;
}
export function weightedMedian(items, valueFn, weightFn = () => 1){
  const valid = [];
  for(const item of items){
    const value = valueFn(item), weight = Math.max(0, +weightFn(item) || 0);
    if(isNum(value) && weight > 0) valid.push({ value, weight });
  }
  if(!valid.length) return null;
  valid.sort((a, b) => a.value - b.value);
  const half = valid.reduce((s, x) => s + x.weight, 0) / 2;
  let run = 0;
  for(const x of valid){ run += x.weight; if(run >= half) return x.value; }
  return valid[valid.length - 1].value;
}
export function weightedMeanParts(parts){
  let w = 0, s = 0;
  for(const p of parts) if(p && isNum(p.value) && p.weight > 0){ s += p.value * p.weight; w += p.weight; }
  return w ? s / w : null;
}
export function rangeOf(values){
  let min = Infinity, max = -Infinity, n = 0;
  for(const x of values) if(isNum(x)){ if(x < min) min = x; if(x > max) max = x; n++; }
  return n > 1 ? max - min : 0;
}

/* ---------- toast ---------- */
let toastTimer = 0;
export function flash(msg){
  let t = $('#toast');
  if(!t){ t = document.createElement('div'); t.id = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 1900);
}

/* load a classic script once (Leaflet) */
const scriptPromises = new Map();
export function loadScript(src){
  if(scriptPromises.has(src)) return scriptPromises.get(src);
  const p = new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = src; s.async = true; s.onload = res; s.onerror = () => rej(new Error('failed ' + src));
    document.head.appendChild(s);
  });
  scriptPromises.set(src, p);
  p.catch(() => scriptPromises.delete(src));
  return p;
}
export function loadStyle(href){
  if(document.querySelector(`link[href="${href}"]`)) return;
  const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = href; document.head.appendChild(l);
}
