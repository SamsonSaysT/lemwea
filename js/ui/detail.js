/* Click-through detail sheets: one hour, or one day (Day / Night / History). */
import { $, $$, esc, avg, median } from '../util.js';
import { state, localDateHour, noonOf } from '../state.js';
import { consensusHourly, consensusDaily, confidenceLabel } from '../wx/blend.js';
import { iconFor, codeLabel } from '../wx/codes.js';
import { aqiLabel } from '../wx/air.js';
import { T, W, P, SNOW, windText, windUnit, visText, durText, fmt, degDelta } from './format.js';
import { moonPhaseAt, skyTime } from './sky.js';
import { createPager } from './pager.js';
import { ico } from './icons.js';
import { renderHistory } from './history.js';
import { backOpen, backClosed } from './back.js';

let pager = null;
const row = (label, value) => value == null || value === '—' || value === '' ? '' : `<div class="detailrow"><span>${esc(label)}</span><b>${value}</b></div>`;

function shell(title, subtitle, body){
  closeDetail();
  const el = document.createElement('div');
  el.id = 'forecastDetail'; el.className = 'forecastdetail';
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', `${title} ${subtitle}`);
  el.innerHTML = `<div class="detailinner"><header class="detailtop"><button class="iconbtn" id="detailClose" aria-label="Close">${ico.close}</button><div><strong>${esc(title)}</strong>${subtitle ? `<small>${esc(subtitle)}</small>` : ''}</div></header><div id="detailBody">${body}</div></div>`;
  document.body.appendChild(el);
  document.documentElement.classList.add('sheetopen');
  $('#detailClose').addEventListener('click', closeDetail);
  document.addEventListener('keydown', onEsc);
  backOpen(closeDetail);
  $('#detailClose').focus({ preventScroll: true });
  return el;
}
const onEsc = e => { if(e.key === 'Escape') closeDetail(); };
export function closeDetail(){
  const el = $('#forecastDetail');
  pager?.destroy(); pager = null;
  if(el){ el._cleanup?.forEach(f => { try{ f(); }catch(_e){} }); el.remove(); }
  document.documentElement.classList.remove('sheetopen');
  document.removeEventListener('keydown', onEsc);
  backClosed(closeDetail);
}

export function openHourlyDetail(epochH){
  const h = consensusHourly(Math.max(72, state.hourlyHours)).find(x => x.epochH === epochH);
  if(!h) return;
  const d = state.detail?.hourly?.get(epochH) || {}, dt = new Date(epochH * 3600000);
  const precip = h.precip ?? d.precip, air = (state.air?.hourly || []).find(x => x.epochH === epochH);
  const night = d.isDay != null ? !d.isDay : (localDateHour(epochH).hour < 7 || localDateHour(epochH).hour >= 19);
  shell(fmt('dh', { weekday: 'long', hour: 'numeric' }).format(dt), fmt('dmd', { month: 'long', day: 'numeric' }).format(dt), `
    <div class="detailhero">${iconFor(h.code, 72, night)}<div class="detailtemp">${T(h.tempC)}<span class="deg">°</span></div>
      <div class="detailcond">${esc(codeLabel(h.code))}</div>${precip != null ? `<div class="detailsub">${Math.round(precip)}% chance of precipitation</div>` : ''}</div>
    <div class="detailrows">
      ${row('Feels like', d.feelsC != null ? `${T(d.feelsC)}°${state.unit}` : null)}
      ${row('Humidity', d.humidity != null ? `${Math.round(d.humidity)}%` : null)}
      ${row('Air quality', air?.aqi != null ? `${Math.round(air.aqi)} · ${esc(aqiLabel(air.aqi))}` : null)}
      ${row('Wind', windText(d.windKmh, d.windDir))}
      ${row('Gusts', d.gustKmh != null ? `${W(d.gustKmh)} ${windUnit()}` : null)}
      ${row(d.snowCm > 0 ? 'Snow' : 'Rain', d.snowCm > 0 ? SNOW(d.snowCm) : (d.rainMm ?? d.precipMm) != null ? P(d.rainMm ?? d.precipMm) : null)}
      ${row('Cloud cover', d.cloud != null ? `${Math.round(d.cloud)}%` : null)}
      ${row('UV index', d.uv != null && !night ? Math.round(d.uv) : null)}
      ${row('Dew point', d.dewC != null ? `${T(d.dewC)}°${state.unit}` : null)}
      ${row('Visibility', d.visibilityM != null ? visText(d.visibilityM) : null)}
      ${row('Pressure', d.pressureHpa != null ? `${Math.round(d.pressureHpa)} hPa` : null)}
    </div><p class="note">Temperature + rain chance = the Lemons multi-source squeeze. Everything else = the local best-match feed.</p>`);
}

/* day/night summaries from the hourly best-match feed */
function periodRows(date, night){
  const out = [];
  state.detail?.hourly?.forEach((r, h) => {
    const l = localDateHour(h); if(l.date !== date) return;
    const day = r.isDay != null ? !!r.isDay : (l.hour >= 7 && l.hour < 19);
    if(night ? !day : day) out.push(r);
  });
  return out;
}
function summarize(date, night){
  const a = periodRows(date, night), d = state.detail?.daily?.get(date) || {}, has = a.length > 0;
  const pick = k => a.map(x => x[k]).filter(v => v != null);
  const gust = pick('gustKmh'), pp = pick('precip');
  return {
    feelsC: night ? (d.feelsLoC ?? (has ? avg(pick('feelsC')) : null)) : (d.feelsHiC ?? (has ? avg(pick('feelsC')) : null)),
    windKmh: has ? avg(pick('windKmh')) ?? d.windKmh : d.windKmh, windDir: has ? median(pick('windDir')) ?? d.windDir : d.windDir,
    gustKmh: gust.length ? Math.max(...gust) : d.gustKmh ?? null, precip: pp.length ? Math.max(...pp) : d.precip ?? null,
    cloud: has ? avg(pick('cloud')) : null, humidity: has ? avg(pick('humidity')) : null, dewC: has ? avg(pick('dewC')) : null,
    rainMm: has ? a.reduce((s, x) => s + (x.rainMm || 0), 0) : (!night ? d.rainMm ?? null : null),
    snowCm: has ? a.reduce((s, x) => s + (x.snowCm || 0), 0) : (!night ? d.snowCm ?? null : null),
    precipHours: has ? a.filter(x => (x.precipMm || 0) > .05).length : (!night ? d.precipHours ?? null : null)
  };
}
function dayPanel(date, day, night){
  const sum = summarize(date, night), det = state.detail?.daily?.get(date) || {};
  const temp = night ? day.loC : day.hiC, code = night ? (det.code ?? day.code) : day.code, pop = sum.precip ?? day.precip;
  const uvTxt = det.uv != null ? `${det.uv.toFixed(1)} · ${det.uv < 3 ? 'low' : det.uv < 6 ? 'moderate' : det.uv < 8 ? 'high' : 'very high'}` : null;
  const moon = moonPhaseAt(noonOf(date));
  const conf = !night && day.confidence ? `<div class="confidence ${day.confidence}"><span>Forecast confidence</span><b>${confidenceLabel(day.confidence)}</b>${day.spreadC != null ? `<small>Models spread ${degDelta(day.spreadC).toFixed(1)}° · ${esc(day.blendMode || '')}${day.ensembleCount ? ` · ${day.ensembleCount} ensemble${day.ensembleCount === 1 ? '' : 's'}` : ''}</small>` : ''}</div>` : '';
  return `<div class="detailhero">${iconFor(code, 72, night)}<div class="detailtemp">${T(temp)}<span class="deg">°</span></div><div class="detailcond">${night ? 'Overnight low' : 'High'} · ${esc(codeLabel(code))}</div>${pop != null ? `<div class="detailsub">${Math.round(pop)}% chance of precipitation</div>` : ''}</div>
    ${conf}
    <div class="detailrows">
      ${row('Feels like', sum.feelsC != null ? `${T(sum.feelsC)}°${state.unit}` : null)}
      ${row('Humidity', sum.humidity != null ? `${Math.round(sum.humidity)}%` : null)}
      ${row('Wind', windText(sum.windKmh, sum.windDir))}
      ${row('Max gusts', sum.gustKmh != null ? `${W(sum.gustKmh)} ${windUnit()}` : null)}
      ${row('Hours with precipitation', sum.precipHours != null ? `${sum.precipHours} hr${sum.precipHours === 1 ? '' : 's'}` : null)}
      ${row(sum.snowCm > 0 ? 'Snow' : 'Rain', sum.snowCm > 0 ? SNOW(sum.snowCm) : sum.rainMm != null ? P(sum.rainMm) : null)}
      ${!night ? row('Max UV index', uvTxt) : ''}
      ${row('Cloud cover', sum.cloud != null ? `${Math.round(sum.cloud)}%` : null)}
      ${row('Dew point', sum.dewC != null ? `${T(sum.dewC)}°${state.unit}` : null)}
    </div>
    <div class="celestial"><span class="kicker">${night ? 'Moon' : 'Sun'}</span>${night
      ? row('Phase', moon.name) + row('Illumination', `${Math.round(moon.frac * 100)}%`)
      : row('Sunrise', det.sunrise ? skyTime(det.sunrise) : null) + row('Sunset', det.sunset ? skyTime(det.sunset) : null) + row('Daylight', durText(det.daylightSec))}</div>`;
}

export function openDailyDetail(date){
  const day = consensusDaily().find(x => x.date === date); if(!day) return;
  const tabs = ['day', 'night', 'history'];
  const el = shell(state.loc.name, noonOf(date).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' }), `
    <nav class="detailtabs" role="tablist">${tabs.map((t, i) => `<button role="tab" data-dtab="${t}" aria-selected="${i === 0}">${t[0].toUpperCase() + t.slice(1)}</button>`).join('')}<i class="tabbar"></i></nav>
    <div class="detailstage"><div class="detailtrack">${tabs.map(t => `<section class="detailpanel" data-dpanel="${t}"></section>`).join('')}</div></div>`);
  const panels = tabs.map(t => $(`[data-dpanel="${t}"]`, el)), nav = $('.detailtabs', el), bar = $('.tabbar', nav);
  const rendered = new Set();
  const ensure = key => {
    if(rendered.has(key)) return; rendered.add(key);
    const p = panels[tabs.indexOf(key)];
    if(key === 'history') renderHistory(p, date, day, () => pager?.refresh(), el);
    else p.innerHTML = dayPanel(date, day, key === 'night');
  };
  ensure('day'); ensure('night');
  pager = createPager({
    stage: $('.detailstage', el), track: $('.detailtrack', el), panels, keys: tabs,
    ignore: 'button,a,input,.hplot,.hchartmodes',
    indicator: (pos, dragging) => { bar.style.transform = `translateX(${pos * 100}%)`; nav.classList.toggle('swiping', dragging); },
    onNeighbor: ensure,
    onChange: key => { ensure(key); $$('[data-dtab]', nav).forEach(b => b.setAttribute('aria-selected', String(b.dataset.dtab === key))); }
  });
  nav.addEventListener('click', e => { const b = e.target.closest('[data-dtab]'); if(b) pager.go(b.dataset.dtab); });
}
