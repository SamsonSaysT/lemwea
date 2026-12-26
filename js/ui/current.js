/* Current tab: the lemon, the number, the vibe, the receipts. */
import { esc } from '../util.js';
import { state } from '../state.js';
import { consensusCurrent, consensusDaily, todayHiLo } from '../wx/blend.js';
import { codeLabel, iconFor } from '../wx/codes.js';
import { T, W, windUnit, degDelta } from './format.js';
import { lemonsSays } from './says.js';
import { renderSkyStrip, solarPosition } from './sky.js';
import { lemonArt, wireLemon } from '../lemon/lemon.js';
import { wireSourceChips } from './sourcesheet.js';

function nowDetail(){
  const h = Math.floor(Date.now() / 3600000);
  return state.detail?.hourly?.get(h) || state.detail?.hourly?.get(h + 1) || {};
}

export function renderCurrent(el){
  const cur = consensusCurrent(), today = consensusDaily()[0], hl = todayHiLo(today), det = nowDetail();
  const omitted = new Set(cur.omittedIds || []);
  const chips = state.sources.map(s => {
    /* each one opens its own forecast (sourcesheet.js) */
    if(s.ok === false) return `<button type="button" class="chip err" data-src="${esc(s.id)}" title="Didn’t answer this time">${esc(s.name)}</button>`;
    if(!s.current || s.current.tempC == null) return '';
    const out = omitted.has(s.id);
    return `<button type="button" class="chip${out ? ' outlier' : ''}" data-src="${esc(s.id)}"${out ? ' title="Ignored as an outlier for this squeeze"' : ''}>${esc(s.name)} <b>${T(s.current.tempC)}°</b>${out ? '<em>outlier</em>' : ''}</button>`;
  }).join('');
  const outCount = Math.max(0, (cur.totalCount || cur.count) - cur.count);
  const spread = degDelta(cur.spreadC || 0).toFixed(1);
  /* the row under the words: rain is always in it; by day UV takes humidity's seat */
  const uvNow = det.uv != null && det.isDay;
  /* from the sun itself, so it's right to the minute and still right when the hourly detail didn't load */
  const night = solarPosition(state.loc.lat, state.loc.lon).altitude < -.83;

  el.innerHTML = `<div class="current">
    <div class="fold">
    <div class="hero">
      ${renderSkyStrip()}
      ${lemonArt({ code: cur.code, night: night, tempC: cur.tempC, windKmh: cur.windKmh })}
      <div class="bigtemp" aria-label="${T(cur.tempC)} degrees">${T(cur.tempC)}<span class="deg">°</span><span class="unit">${state.unit}</span></div>
      <div class="nowline">
        <div class="cond">${iconFor(cur.code, 26, night)}<span>${esc(codeLabel(cur.code))}</span></div>
        ${hl.hi != null || hl.lo != null ? `<div class="hilo"><span>H ${T(hl.hi)}°</span><span>L ${T(hl.lo)}°</span></div>` : ''}
      </div>
    </div>
    <div class="side">
      <p class="says"><span class="kicker">Lemons says</span>${esc(lemonsSays(cur))}</p>
      <div class="stats nowstats">
        <div class="stat"><span class="k">Feels like</span><span class="v">${T(cur.feelsC ?? cur.tempC)}°</span></div>
        ${uvNow ? `<div class="stat"><span class="k">UV<i> index</i></span><span class="v">${Math.round(det.uv)}</span></div>`
          : `<div class="stat"><span class="k">Humidity</span><span class="v">${cur.humidity != null ? Math.round(cur.humidity) : '—'}<small>%</small></span></div>`}
        <div class="stat"><span class="k">Wind</span><span class="v">${W(cur.windKmh)}<small>${windUnit()}</small></span></div>
        <div class="stat"><span class="k">Rain<i> chance</i></span><span class="v">${cur.precip != null ? Math.round(cur.precip) : '—'}<small>%</small></span></div>
      </div>
    </div>
    </div>
    <section class="opinions">
        <h3 class="kicker">Second opinions</h3>
        <p class="agree">${cur.count}${cur.totalCount && cur.totalCount !== cur.count ? ` of ${cur.totalCount}` : ''} sources squeezed${outCount ? ` · <b>${outCount} wild ${outCount === 1 ? 'outlier' : 'outliers'} ignored</b>` : ` · they agree within <b>${spread}°</b>`}</p>
        <p class="chiphint">Tap one for its own forecast.</p>
        <div class="chips">${chips}</div>
    </section>
  </div>`;

  wireLemon(el);
  wireSourceChips(el);
  markFold();
}

/* On a phone the first screen ends right under the stats row, with Second opinions starting
   below the fold (css: ".fold"). The CSS needs to know how much page sits above the forecast
   (header, city, any alerts, the tabs), so that gets measured here. */
function markFold(){
  const fold = document.querySelector('.fold');
  if(fold) document.documentElement.style.setProperty('--topoff', `${Math.round(fold.getBoundingClientRect().top + window.scrollY)}px`);
}
addEventListener('resize', markFold);
document.fonts?.ready.then(markFold);
