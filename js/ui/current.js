/* Current tab: the lemon, the number, the vibe, the receipts. */
import { $, esc } from '../util.js';
import { state } from '../state.js';
import { consensusCurrent, consensusDaily, todayHiLo } from '../wx/blend.js';
import { codeLabel, iconFor } from '../wx/codes.js';
import { T, W, windUnit, degDelta } from './format.js';
import { lemonsSays } from './says.js';
import { renderSkyStrip } from './sky.js';
import { lemonWeather } from '../lemon/weather.js';
import * as lemon from '../lemon/lemon.js';

function nowDetail(){
  const h = Math.floor(Date.now() / 3600000);
  return state.detail?.hourly?.get(h) || state.detail?.hourly?.get(h + 1) || {};
}

export function renderCurrent(el){
  const cur = consensusCurrent(), today = consensusDaily()[0], hl = todayHiLo(today), det = nowDetail();
  const omitted = new Set(cur.omittedIds || []);
  const chips = state.sources.map(s => {
    if(s.ok === false) return `<span class="chip err" title="Didn’t answer this time">${esc(s.name)}</span>`;
    if(!s.current || s.current.tempC == null) return '';
    const out = omitted.has(s.id);
    return `<span class="chip${out ? ' outlier' : ''}"${out ? ' title="Ignored as an outlier for this squeeze"' : ''}>${esc(s.name)} <b>${T(s.current.tempC)}°</b>${out ? '<em>outlier</em>' : ''}</span>`;
  }).join('');
  const outCount = Math.max(0, (cur.totalCount || cur.count) - cur.count);
  const spread = degDelta(cur.spreadC || 0).toFixed(1);
  const uv = det.uv;

  el.innerHTML = `<div class="current">
    <div class="hero">
      ${renderSkyStrip()}
      <div class="herolemon" data-lemon><div class="lemongrab" tabindex="0" role="button" aria-label="Squeeze the lemon"></div></div>
      <div class="bigtemp" aria-label="${T(cur.tempC)} degrees">${T(cur.tempC)}<span class="deg">°</span><span class="unit">${state.unit}</span></div>
      <div class="cond">${iconFor(cur.code, 26, det.isDay === 0)}<span>${esc(codeLabel(cur.code))}</span></div>
      ${hl.hi != null || hl.lo != null ? `<div class="hilo"><span>H ${T(hl.hi)}°</span><span>L ${T(hl.lo)}°</span></div>` : ''}
    </div>
    <div class="side">
      <p class="says"><span class="kicker">Lemons says</span>${esc(lemonsSays(cur))}</p>
      <div class="stats">
        <div class="stat"><span class="k">Feels like</span><span class="v">${T(cur.feelsC ?? cur.tempC)}°</span></div>
        <div class="stat"><span class="k">Humidity</span><span class="v">${cur.humidity != null ? Math.round(cur.humidity) : '—'}<small>%</small></span></div>
        <div class="stat"><span class="k">Wind</span><span class="v">${W(cur.windKmh)}<small>${windUnit()}</small></span></div>
        <div class="stat"><span class="k">${uv != null && det.isDay ? 'UV index' : 'Rain chance'}</span><span class="v">${uv != null && det.isDay ? Math.round(uv) : (cur.precip != null ? Math.round(cur.precip) : '—')}<small>${uv != null && det.isDay ? '' : '%'}</small></span></div>
      </div>
      <section class="opinions">
        <h3 class="kicker">Second opinions</h3>
        <p class="agree">${cur.count}${cur.totalCount && cur.totalCount !== cur.count ? ` of ${cur.totalCount}` : ''} sources squeezed${outCount ? ` · <b>${outCount} wild ${outCount === 1 ? 'outlier' : 'outliers'} ignored</b>` : ` · they agree within <b>${spread}°</b>`}</p>
        <div class="chips">${chips}</div>
      </section>
    </div>
  </div>`;

  const weather = lemonWeather({
    lat: state.loc.lat, lon: state.loc.lon, code: cur.code, tempC: cur.tempC, windKmh: cur.windKmh,
    cloud: det.cloud ?? null, alerts: state.alerts
  });
  lemon.attach($('.herolemon', el), { mode: 'hero', weather });
  lemon.setWeather(weather);
}
