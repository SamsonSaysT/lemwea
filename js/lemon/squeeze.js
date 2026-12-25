/* The wait: the lemon gets pressed until the forecast is in. The same two halves the intro cuts,
   and the same squeeze lemoncoords does while it looks for satellites. */
const HALVES = `<div class="halfwrap l"><svg class="half l" viewBox="0 0 200 400" aria-hidden="true">
    <path d="M200 60C120 60 46 110 24 170 10 178 2 192 2 200s8 22 22 30c22 60 96 110 176 110Z" fill="var(--zest)" stroke="var(--ink)" stroke-width="5" stroke-linejoin="round"/>
    <g transform="translate(160,60) rotate(-42)"><path d="M0 0Q26-27 80 0 26 27 0 0Z" fill="var(--leaf)" stroke="var(--ink)" stroke-width="5" stroke-linejoin="round"/></g>
    <path d="M68 172C89 138 120 116 157 106" fill="none" stroke="#FFFDF4" stroke-width="13" stroke-linecap="round"/>
    <rect x="186" y="60" width="14" height="280" fill="var(--pith)" stroke="var(--ink)" stroke-width="5"/><rect x="192" y="78" width="8" height="244" fill="var(--flesh)"/>
  </svg></div>
  <div class="halfwrap r"><svg class="half r" viewBox="0 0 200 400" aria-hidden="true">
    <path d="M0 60c80 0 154 50 176 110 14 8 22 22 22 30s-8 22-22 30C154 290 80 340 0 340Z" fill="var(--zest)" stroke="var(--ink)" stroke-width="5" stroke-linejoin="round"/>
    <rect x="0" y="60" width="14" height="280" fill="var(--pith)" stroke="var(--ink)" stroke-width="5"/><rect x="0" y="78" width="8" height="244" fill="var(--flesh)"/>
    <ellipse cx="7" cy="150" rx="3.5" ry="7" fill="var(--rind)"/><ellipse cx="7" cy="250" rx="3.5" ry="7" fill="var(--rind)"/>
  </svg></div>
  <span class="drip d1"></span><span class="drip d2"></span>`;

const MIN_SHOW = 700;          // long enough to read as a squeeze, not a flash
let el = null, shownAt = 0, hideTimer = 0;

export function showSqueeze(){
  clearTimeout(hideTimer);
  if(el) return;
  el = document.createElement('div');
  el.className = 'squeeze';
  el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'polite');
  el.innerHTML = `<div class="stage">${HALVES}</div>
    <div class="squeezetext"><div class="sqtitle">Squeezing the sources…</div>
    <div class="sqacc">ECMWF · GFS · ICON · UKMO · Météo‑France · GEM · NWS · air + pollen</div></div>`;
  document.body.appendChild(el);
  shownAt = performance.now();
}
export function hideSqueeze(now = false){
  clearTimeout(hideTimer);
  if(!el) return;
  hideTimer = setTimeout(() => {
    const gone = el; el = null;
    if(!gone) return;
    gone.classList.add('out');
    setTimeout(() => gone.remove(), 240);
  }, now ? 0 : Math.max(0, MIN_SHOW - (performance.now() - shownAt)));
}
