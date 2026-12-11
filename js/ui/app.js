/* App shell: header, location screen, loading, the five tabs, sheets, theme + units. */
import { $, $$, esc, store, dateFormatter } from '../util.js';
import { state, TABS } from '../state.js';
import { loadWeather, cancelWeatherLoad } from '../wx/load.js';
import { resetBlendMemo } from '../wx/blend.js';
import { createPager } from './pager.js';
import { openSheet, closeSheet } from './sheet.js';
import { ico, lemonFruit } from './icons.js';
import { wireSearch, geolocate, cancelGeo, savedMarkup, wireSaved, savePlace, isSaved, shareLink } from './places.js';
import { renderCurrent } from './current.js';
import { renderHourly } from './hourly.js';
import { renderDaily } from './daily.js';
import { renderAir } from './airview.js';
import { radarMarkup, initRadar, destroyRadar, radarSetActive } from './radar.js';
import { closeDetail } from './detail.js';
import * as lemon from '../lemon/lemon.js';

let pager = null;
const app = () => $('#app');

/* ---------- header ---------- */
export function initShell(){
  $('#locbtn').addEventListener('click', openLocationSheet);
  $('#menubtn').addEventListener('click', openSettingsSheet);
  applyTheme(store.get('lemons.theme', 'auto'));
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if(store.get('lemons.theme', 'auto') === 'auto') applyTheme('auto'); });
}
function syncHeader(){
  const b = $('#locbtn');
  b.hidden = !state.loc;
  if(state.loc) $('#locbtnname').textContent = state.loc.name;
}

/* ---------- theme ---------- */
export function applyTheme(choice, save = false){
  const dark = choice === 'dark' || (choice === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#15150F' : '#FFFDF4');
  if(save) store.set('lemons.theme', choice);
  window.dispatchEvent(new Event('lemons:theme'));
}
function setUnit(u){
  if(u === state.unit) return;
  state.unit = u; store.set('lemons.unit', u);
  if(state.loc && state.okSources.length) renderApp();
}

/* ---------- location ---------- */
export function setLocation(loc){
  cancelGeo(); closeSheet(); closeDetail();
  destroyRadar();
  pager?.destroy(); pager = null;
  Object.assign(state, { loc, historyCache: {}, sources: [], okSources: [], detail: null, outlook: null, dailyGuidance: null, tz: undefined, sun: null, alerts: [], air: null, tab: 'current' });
  resetBlendMemo();
  syncHeader();
  window.scrollTo({ top: 0 });
  load();
}
async function load(){
  renderLoading();
  const r = await loadWeather();
  if(r === 'stale') return;
  if(r === 'empty'){
    app().innerHTML = `<div class="msg"><h2>The lemon came up dry.</h2><p>Couldn’t reach any weather source — check the connection and <button class="linkish" id="retry">try again</button>.</p></div>`;
    $('#retry').addEventListener('click', load);
    return;
  }
  renderApp();
}

export function renderLocationScreen(){
  cancelWeatherLoad(); destroyRadar(); pager?.destroy(); pager = null;
  state.loc = null; syncHeader();
  app().innerHTML = `<div class="locscreen">
    <div class="herolemon small" data-lemon><div class="lemongrab" tabindex="0" role="button" aria-label="Squeeze the lemon"></div></div>
    <h1>Where are you, Lemons?</h1>
    <p class="lede">Pick a spot and I’ll blend every free forecast model I can reach into one juicy consensus.</p>
    <button class="btn" id="geobtn">${ico.locate}<span>Use my location</span></button>
    <p class="locerror" id="locerror" role="status">${window.isSecureContext ? '' : 'Location needs HTTPS — open the https:// site (or localhost).'}</p>
    <div class="searchbox">${ico.search}<input id="citysearch" type="search" placeholder="City, town, or ZIP" autocomplete="off" enterkeyhint="search" aria-label="Search for a city, town, or ZIP code"></div>
    <ul class="results" id="cityresults"></ul>
    <div id="savedwrap">${savedBlock()}</div>
  </div>`;
  lemon.attach($('.locscreen .herolemon'), { mode: 'hero' });
  $('#geobtn').addEventListener('click', () => geolocate($('#geobtn'), $('#locerror'), setLocation));
  wireSearch($('#citysearch'), $('#cityresults'), setLocation);
  const sw = $('#savedwrap');
  wireSaved(sw, setLocation, () => { sw.innerHTML = savedBlock(); });
}
const savedBlock = () => state.savedPlaces.length ? `<h3 class="kicker">Saved spots</h3>${savedMarkup()}` : '';

function renderLoading(){
  app().innerHTML = `<div class="msg loading">
    <div class="herolemon loadinglemon" data-lemon></div>
    <h2>Squeezing the sources…</h2>
    <p>ECMWF · GFS · ICON · UKMO · Météo-France · GEM · NWS · air + pollen</p></div>`;
  lemon.attach($('.loadinglemon'), { mode: 'loading' });
}

/* ---------- forecast ---------- */
function alertsMarkup(){
  if(!state.alerts?.length) return '';
  const until = a => a.expires ? `until ${dateFormatter('hm', 'en-US', { hour: 'numeric', minute: '2-digit', weekday: 'short', timeZone: state.tz }).format(new Date(a.expires))}` : '';
  return `<div class="alertstack">${state.alerts.map(a => `<details class="lemonalert">
    <summary>${lemonFruit(16)}<span class="alertkind">${esc(a.event)}</span><span class="alertwhen">${esc(until(a))}</span></summary>
    ${a.headline ? `<p class="alertline">${esc(a.headline)}</p>` : ''}${a.instruction ? `<p class="alertmore">${esc(a.instruction)}</p>` : ''}
  </details>`).join('')}</div>`;
}
const tabLabel = t => t === 'air' ? 'Air' : t[0].toUpperCase() + t.slice(1);

export function renderApp(){
  closeDetail(); destroyRadar(); pager?.destroy(); pager = null;
  syncHeader();
  const okCount = state.okSources.length;
  app().innerHTML = `
    ${alertsMarkup()}
    <nav class="tabs" role="tablist" aria-label="Forecast views">
      ${TABS.map(t => `<button role="tab" id="tab-${t}" aria-controls="view-${t}" data-tab="${t}" aria-selected="${state.tab === t}">${tabLabel(t)}</button>`).join('')}
      <i class="tabbar" aria-hidden="true"></i>
    </nav>
    <div class="viewstage" id="viewstage"><div class="viewtrack">
      ${TABS.map(t => `<section id="view-${t}" class="panelview" role="tabpanel" aria-labelledby="tab-${t}"></section>`).join('')}
    </div></div>
    <footer class="foot"><span>Updated ${esc(dateFormatter('upd', 'en-US', { hour: 'numeric', minute: '2-digit' }).format(new Date(state.updated)))} · ${okCount} sources</span><button class="linkish" id="aboutblend">How the blend works</button></footer>`;
  renderCurrent($('#view-current'));
  renderHourly($('#view-hourly'));
  renderDaily($('#view-daily'));
  $('#view-radar').innerHTML = radarMarkup();
  renderAir($('#view-air'));
  $('#aboutblend').addEventListener('click', openAbout);

  const nav = $('nav.tabs'), bar = $('.tabbar', nav);
  const panels = TABS.map(t => $('#view-' + t));
  pager = createPager({
    stage: $('#viewstage'), track: $('.viewtrack'), panels, keys: TABS, initial: Math.max(0, TABS.indexOf(state.tab)),
    ignore: 'input,select,textarea,a,.hrange,.segmented,.playbtn,.maplock,.maptool,.scrub,.airtimeline,.hgraph,.lemongrab,.radarmapframe:not(.maplocked)',
    indicator: (pos, dragging) => { bar.style.transform = `translateX(${pos * 100}%)`; nav.classList.toggle('swiping', dragging); },
    onNeighbor: key => { if(key === 'radar') initRadar(); },
    onChange: (key, i) => {
      state.tab = key;
      $$('[data-tab]', nav).forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === key)));
      if(key === 'radar'){ initRadar(); radarSetActive(true); } else radarSetActive(false);
    }
  });
  nav.addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if(b) pager.go(b.dataset.tab); });
  nav.addEventListener('keydown', e => {
    if(e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const i = TABS.indexOf(state.tab) + (e.key === 'ArrowRight' ? 1 : -1);
    if(TABS[i]){ pager.go(TABS[i]); $(`[data-tab="${TABS[i]}"]`, nav).focus(); }
  });
  if(state.tab === 'radar'){ initRadar(); radarSetActive(true); }
}
export const refreshPager = () => pager?.refresh();

/* ---------- sheets ---------- */
function openLocationSheet(){
  const here = state.loc;
  openSheet({
    title: 'Where to?', className: 'locsheet',
    body: `<div class="searchbox">${ico.search}<input id="sheetsearch" type="search" placeholder="City, town, or ZIP" autocomplete="off" enterkeyhint="search" aria-label="Search places"></div>
      <ul class="results" id="sheetresults"></ul>
      <div class="sheetrow">
        <button class="btn ghost" id="sheetgeo">${ico.locate}<span>Use my location</span></button>
        ${here && !isSaved(here) ? `<button class="btn ghost" id="sheetsave">${ico.star}<span>Save ${esc(here.name)}</span></button>` : ''}
      </div>
      <p class="locerror" id="sheeterr" role="status"></p>
      <div id="sheetsaved">${savedBlock()}</div>`,
    onMount: s => {
      const input = $('#sheetsearch', s.el);
      wireSearch(input, $('#sheetresults', s.el), setLocation);
      $('#sheetgeo', s.el).addEventListener('click', () => geolocate($('#sheetgeo', s.el), $('#sheeterr', s.el), setLocation));
      $('#sheetsave', s.el)?.addEventListener('click', e => { savePlace(state.loc); e.currentTarget.remove(); $('#sheetsaved', s.el).innerHTML = savedBlock(); });
      const sv = $('#sheetsaved', s.el);
      wireSaved(sv, setLocation, () => { sv.innerHTML = savedBlock(); });
      if(matchMedia('(pointer:fine)').matches) setTimeout(() => input.focus(), 60);
    }
  });
}
function seg(name, opts, value){
  return `<div class="segmented" role="radiogroup" aria-label="${esc(name)}">${opts.map(([v, l]) => `<button type="button" role="radio" data-v="${v}" aria-checked="${v === value}">${l}</button>`).join('')}</div>`;
}
function openSettingsSheet(){
  const theme = store.get('lemons.theme', 'auto');
  openSheet({
    title: 'Settings', className: 'settingssheet',
    body: `<div class="setrow"><span>Units</span>${seg('Units', [['F', '°F · mph'], ['C', '°C · km/h']], state.unit)}</div>
      <div class="setrow"><span>Theme</span>${seg('Theme', [['auto', 'Auto'], ['light', 'Light'], ['dark', 'Midnight']], theme)}</div>
      ${state.loc ? `<button class="setlink" id="setshare">${ico.share}<span>Share this forecast</span></button>` : ''}
      ${state.loc ? `<button class="setlink" id="setchange">${ico.search}<span>Change location</span></button>` : ''}
      <button class="setlink" id="setintro">${lemonFruit(16)}<span>Replay the intro</span></button>
      <button class="setlink" id="setabout"><span class="setdot">i</span><span>How the blend works</span></button>`,
    onMount: s => {
      const [u, t] = $$('.segmented', s.el);
      u.addEventListener('click', e => { const b = e.target.closest('[data-v]'); if(!b) return; $$('[data-v]', u).forEach(x => x.setAttribute('aria-checked', String(x === b))); setUnit(b.dataset.v); });
      t.addEventListener('click', e => { const b = e.target.closest('[data-v]'); if(!b) return; $$('[data-v]', t).forEach(x => x.setAttribute('aria-checked', String(x === b))); applyTheme(b.dataset.v, true); });
      $('#setshare', s.el)?.addEventListener('click', () => { shareLink(); });
      $('#setchange', s.el)?.addEventListener('click', () => { s.close(); setTimeout(openLocationSheet, 200); });
      $('#setintro', s.el).addEventListener('click', () => { try{ sessionStorage.removeItem('lemons.intro'); }catch(e){} location.reload(); });
      $('#setabout', s.el).addEventListener('click', () => { s.close(); setTimeout(openAbout, 200); });
    }
  });
}
function openAbout(){
  openSheet({
    title: 'How the blend works', className: 'aboutsheet',
    body: `<p>Every source with an opinion for the spot gets squeezed: ECMWF, NOAA GFS, DWD ICON, UK Met Office, Météo-France, Environment Canada GEM and JMA via Open-Meteo, plus NWS/weather.gov in the US, MET Norway, and Bright Sky in Germany.</p>
      <p>A rogue model gets dropped automatically before averaging. Daily highs and lows lean on local guidance (NWS + NOAA’s blend in the US) for the first few days, then on ensemble means as the forecast gets farther out.</p>
      <p>The daily list stops at 10 days on purpose. Past that, day-by-day numbers are mostly noise, so <b>Further out</b> only shows the broad pattern from ECMWF’s 46-day ensemble — warmer, cooler, wetter, drier than usual.</p>
      <p class="credits">Air quality: EPA AirNow ground monitors, CAMS via Open-Meteo. Radar: Iowa Environmental Mesonet (NEXRAD), RainViewer. Maps © OpenStreetMap contributors, USGS, Esri. Made with 🍋 for Lemons.</p>`
  });
}
