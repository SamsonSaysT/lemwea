/* Radar. In the lower 48: six hours of NEXRAD (Iowa Environmental Mesonet n0q, one provider so the
   colours never jump). Elsewhere, or if IEM is down: RainViewer's last ~2 hours.
   (RainViewer dropped its future “nowcast” frames on Jan 1, 2026.) Leaflet loads on first open. */
import { $, $$, store, fetchJSON, loadScript, loadStyle, deviceHints, dateFormatter } from '../util.js';
import { state } from '../state.js';
import { lemonFruit, ico } from './icons.js';
import { refreshPager } from './app.js';

const LEAFLET = 'vendor/leaflet-1.9.4/leaflet.js', LEAFLET_CSS = 'vendor/leaflet-1.9.4/leaflet.css';
const IEM_WMS = 'https://mesonet.agron.iastate.edu/cgi-bin/wms/nexrad/n0q-t.cgi';
const inConus = (lat, lon) => lat >= 24 && lat <= 50 && lon >= -125 && lon <= -66;
const OPACITY = .78;

export function radarMarkup(){
  return `<div class="radarwrap">
    <div class="radarstage" id="radarstage">
      <div class="radarmapframe maplocked" id="radarmapframe">
        <div id="map" aria-label="Precipitation radar map"></div>
        <button class="maptool mapfullscreen" id="mapfullscreen" type="button" aria-label="Open radar fullscreen">${ico.expand}</button>
        <button class="maptool maplemon" id="maplemon" type="button" aria-pressed="true" aria-label="Hide location lemon">${lemonFruit(18)}</button>
        <button class="maplock" id="maplock" type="button" aria-pressed="true" aria-label="Unlock radar map">${ico.lock}<span>unlock map</span></button>
        <button class="maptool mapclose" id="mapclose" type="button" aria-label="Exit radar fullscreen">${ico.close}</button>
      </div>
      <div class="radarcontrols">
        <div class="radarui">
          <button class="playbtn" id="radarplay" aria-label="Play radar animation"><svg id="playicon" width="16" height="16" viewBox="0 0 24 24" fill="currentColor">${ico.play}</svg></button>
          <input class="scrub" id="radarscrub" type="range" min="0" max="0" value="0" aria-label="Radar frame">
          <span class="frametime" id="radartime">—</span>
        </div>
        <div class="segmented basemaps" role="radiogroup" aria-label="Basemap">
          <button type="button" role="radio" data-basemap="street" aria-checked="true">Street</button>
          <button type="button" role="radio" data-basemap="topo" aria-checked="false">Topo</button>
          <button type="button" role="radio" data-basemap="satellite" aria-checked="false">Satellite</button>
        </div>
      </div>
    </div>
    <p class="radarnote" id="radaroutlook"></p>
    <p class="note" id="radarsrc"></p>
  </div>`;
}

export function radarSetActive(on){ state.radar?.setActive?.(on); }
export function destroyRadar(){ if(state.radar){ state.radar.destroy(); state.radar = null; } }

let starting = false;
export async function initRadar(){
  if(state.radar){ state.radar.map.invalidateSize(); return; }
  if(starting || !$('#map')) return;
  starting = true;
  try{
    loadStyle(LEAFLET_CSS);
    await loadScript(LEAFLET);
  }catch(e){
    starting = false;
    const m = $('#map'); if(m) m.innerHTML = '<p class="msg">The map library didn’t load.</p>';
    return;
  }
  starting = false;
  if(!$('#map') || state.radar) return;
  start(window.L);
}

function start(L){
  const loc = state.loc;
  const map = L.map('map', { zoomControl: true, attributionControl: true, minZoom: 3 }).setView([loc.lat, loc.lon], 7);
  setTimeout(() => map.invalidateSize(), 80);
  map.createPane('lemonsBase').style.zIndex = 200;
  const rp = map.createPane('lemonsRadar'); rp.style.zIndex = 380; rp.style.pointerEvents = 'none';
  map.createPane('lemonsMarker').style.zIndex = 520;
  const basemaps = {
    street: L.tileLayer('https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png', { pane: 'lemonsBase', subdomains: 'abc', maxZoom: 19, attribution: '© OpenStreetMap contributors · HOT' }),
    topo: L.tileLayer('https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer/tile/{z}/{y}/{x}', { pane: 'lemonsBase', maxNativeZoom: 16, maxZoom: 19, attribution: 'USGS' }),
    satellite: L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { pane: 'lemonsBase', maxZoom: 19, attribution: 'Esri, Maxar, Earthstar Geographics' })
  };
  let baseName = basemaps[store.get('lemons.radarBase')] ? store.get('lemons.radarBase') : 'street';
  basemaps[baseName].addTo(map);
  const marker = L.marker([loc.lat, loc.lon], { pane: 'lemonsMarker', interactive: false, keyboard: false,
    icon: L.divIcon({ className: 'lemonmapmarker', html: lemonFruit(30, loc.name || 'Forecast location'), iconSize: [30, 30], iconAnchor: [15, 15] }) });

  const R = state.radar = {
    map, frames: [], layers: {}, meta: {}, idx: 0, displayedIdx: -1, desiredIdx: 0, playing: false, timer: null, frameRaf: 0, swapTimer: null, moveTimer: null,
    locked: true, scrubbing: false, tabActive: true, resumeOnTab: false, resumeOnShow: false, active: null, pending: null, pendingIdx: -1, swapSeq: 0,
    hot: new Set(), gen: 0, queue: [], bg: false, fitWidth: 0, normalH: '', fallbackFs: false, fsHolder: null, fsSession: false, fsWasLocked: null, fsH: '', fsW: 0,
    conc: deviceHints.saveData || deviceHints.slowNetwork ? 2 : deviceHints.constrainedMemory || deviceHints.constrainedCpu ? 3 : 4,
    handlers: [],
    on(target, ev, fn, opts){ target.addEventListener(ev, fn, opts); this.handlers.push(() => target.removeEventListener(ev, fn, opts)); },
    destroy(){
      clearTimeout(this.timer); clearTimeout(this.swapTimer); clearTimeout(this.moveTimer); cancelAnimationFrame(this.frameRaf);
      this.gen++; this.handlers.forEach(f => f()); restoreFallbackFs(); map.remove();
    }
  };
  const timeFmt = dateFormatter('radar-t', 'en-US', { hour: 'numeric', minute: '2-digit', timeZone: state.tz || undefined });
  const scrub = $('#radarscrub'), timeEl = $('#radartime'), play = $('#radarplay'), playIcon = $('#playicon');
  const frame = $('#radarmapframe'), lockBtn = $('#maplock'), lemonBtn = $('#maplemon'), stage = $('#radarstage'), fsBtn = $('#mapfullscreen');

  /* ---- gesture lock: locked by default so swipes over the map change tabs ---- */
  function setLocked(locked){
    R.locked = !!locked;
    frame.classList.toggle('maplocked', R.locked);
    lockBtn.setAttribute('aria-pressed', String(R.locked));
    lockBtn.setAttribute('aria-label', R.locked ? 'Unlock radar map' : 'Lock radar map');
    lockBtn.innerHTML = `${R.locked ? ico.lock : ico.unlock}<span>${R.locked ? 'unlock map' : 'lock map'}</span>`;
    const m = R.locked ? 'disable' : 'enable';
    ['dragging', 'touchZoom', 'doubleClickZoom', 'scrollWheelZoom', 'boxZoom', 'keyboard'].forEach(k => map[k]?.[m]());
  }
  lockBtn.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); setLocked(!R.locked); });
  setLocked(true);

  function setMarker(show){
    show ? marker.addTo(map) : map.removeLayer(marker);
    store.set('lemons.radarPinVisible', !!show);
    lemonBtn.setAttribute('aria-pressed', String(!!show));
    lemonBtn.setAttribute('aria-label', show ? 'Hide location lemon' : 'Show location lemon');
  }
  lemonBtn.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); setMarker(!map.hasLayer(marker)); });
  setMarker(store.get('lemons.radarPinVisible') !== false);

  function setBasemap(name){
    if(!basemaps[name] || baseName === name) return;
    Object.entries(basemaps).forEach(([k, l]) => k === name ? l.addTo(map) : map.removeLayer(l));
    baseName = name; store.set('lemons.radarBase', name);
    $$('[data-basemap]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.basemap === name)));
  }
  $$('[data-basemap]').forEach(b => { b.setAttribute('aria-checked', String(b.dataset.basemap === baseName)); b.addEventListener('click', () => setBasemap(b.dataset.basemap)); });

  /* ---- fit the console above the fold (measured, then frozen so browser chrome can't jiggle it) ---- */
  const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement || null;
  function fit(force = false){
    if(fsEl() === stage || R.fallbackFs) return;
    const w = window.innerWidth;
    if(!force && R.fitWidth && Math.abs(w - R.fitWidth) < 40) return;
    R.fitWidth = w;
    const top = Math.max(0, stage.getBoundingClientRect().top);
    const ch = Math.ceil(stage.querySelector('.radarcontrols').getBoundingClientRect().height || 96);
    const h = Math.min(ch + 520, Math.max(ch + 260, window.innerHeight - top - 12));
    R.normalH = `${Math.round(h)}px`;
    stage.style.setProperty('--radar-h', R.normalH); stage.classList.add('fitted');
    requestAnimationFrame(() => { map.invalidateSize(); refreshPager(); });
  }
  R.on(window, 'resize', () => fit(false), { passive: true });
  R.on(window, 'orientationchange', () => setTimeout(() => fit(true), 90), { passive: true });
  requestAnimationFrame(() => fit(true)); setTimeout(() => fit(true), 140);

  /* ---- fullscreen (native, or a fixed-position fallback) ---- */
  function restoreFallbackFs(){
    if(!R.fallbackFs) return;
    R.fallbackFs = false; stage.classList.remove('isfullscreen');
    if(R.fsHolder?.parentNode){ R.fsHolder.parentNode.insertBefore(stage, R.fsHolder); R.fsHolder.remove(); }
    R.fsHolder = null;
  }
  R.restoreFallbackFs = restoreFallbackFs;
  function syncFs(){
    const on = fsEl() === stage || R.fallbackFs;
    if(on && !R.fsSession){ R.fsSession = true; R.fsWasLocked = R.locked; R.fsH = R.normalH; R.fsW = window.innerWidth; setLocked(false); }
    if(!on && R.fsSession){
      R.fsSession = false; setLocked(R.fsWasLocked !== false);
      if(Math.abs(window.innerWidth - R.fsW) < 40 && R.fsH){ stage.style.setProperty('--radar-h', R.fsH); R.fitWidth = window.innerWidth; }
      else { requestAnimationFrame(() => requestAnimationFrame(() => fit(true))); setTimeout(() => fit(true), 180); }
    }
    fsBtn.innerHTML = on ? ico.shrink : ico.expand;
    fsBtn.setAttribute('aria-label', on ? 'Exit radar fullscreen' : 'Open radar fullscreen');
    requestAnimationFrame(() => { map.invalidateSize(); setTimeout(() => map.invalidateSize(), 120); });
  }
  async function enterFs(){
    try{
      if(stage.requestFullscreen) await stage.requestFullscreen();
      else if(stage.webkitRequestFullscreen) stage.webkitRequestFullscreen();
      else throw 0;
    }catch(e){ R.fsHolder = document.createComment('radar'); stage.parentNode.insertBefore(R.fsHolder, stage); document.body.appendChild(stage); R.fallbackFs = true; stage.classList.add('isfullscreen'); }
    syncFs();
  }
  async function exitFs(){
    try{ if(fsEl()) await (document.exitFullscreen?.() || document.webkitExitFullscreen?.()); else restoreFallbackFs(); }catch(e){ restoreFallbackFs(); }
    syncFs();
  }
  fsBtn.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); (fsEl() === stage || R.fallbackFs) ? exitFs() : enterFs(); });
  $('#mapclose').addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); exitFs(); });
  const fsChange = () => { if(!fsEl() && R.fallbackFs) restoreFallbackFs(); syncFs(); };
  R.on(document, 'fullscreenchange', fsChange); R.on(document, 'webkitfullscreenchange', fsChange);

  /* ---- frames ---- */
  const useIem = inConus(loc.lat, loc.lon);
  const src = $('#radarsrc');
  function iemFrames(){
    const step = 600, latest = Math.floor((Date.now() / 1000 - 600) / 300) * 300;   // composites land ~5–10 min late
    const out = []; for(let t = latest - 6 * 3600; t <= latest; t += step) out.push({ time: t, provider: 'iem' });
    if(out[out.length - 1].time !== latest) out.push({ time: latest, provider: 'iem' });
    return out;
  }
  let rvHost = 'https://tilecache.rainviewer.com', rvFrames = null;
  const rvP = fetchJSON('https://api.rainviewer.com/public/weather-maps.json').then(d => {
    rvHost = d.host || rvHost;
    rvFrames = (d.radar?.past || []).map(f => ({ time: f.time, path: f.path, provider: 'rv' }));
    return rvFrames;
  }).catch(() => (rvFrames = []));

  function useFrames(list, note){
    R.gen++; R.queue = []; R.bg = false;
    Object.values(R.layers).forEach(l => map.hasLayer(l) && map.removeLayer(l));
    R.layers = {}; R.meta = {}; R.active = R.pending = null; R.displayedIdx = -1;
    R.frames = list;
    if(src) src.textContent = note;
    if(!list.length){ timeEl.textContent = 'radar offline'; scrub.max = 0; return; }
    scrub.max = list.length - 1;
    showFrame(list.length - 1);
  }

  const key = f => f.provider === 'iem' ? `iem:${f.time}` : `rv:${f.path}`;
  function layerFor(i){
    const f = R.frames[i]; if(!f) return null;
    const k = key(f);
    if(!R.layers[k]){
      const common = { pane: 'lemonsRadar', opacity: 0, updateWhenIdle: true, updateWhenZooming: false, keepBuffer: 0 };
      const layer = f.provider === 'iem'
        ? L.tileLayer.wms(IEM_WMS, { ...common, layers: 'nexrad-n0q-wmst', time: new Date(f.time * 1000).toISOString().replace('.000', ''), format: 'image/png', transparent: true, maxZoom: 19, attribution: 'NEXRAD © Iowa Environmental Mesonet' })
        : L.tileLayer(`${rvHost}${f.path}/512/{z}/{x}/{y}/2/1_1.png`, { ...common, tileSize: 512, zoomOffset: -1, maxNativeZoom: 7, maxZoom: 19, crossOrigin: true, attribution: 'Radar © RainViewer' });
      const meta = R.meta[k] = { ready: false, warmed: false, promise: null, preloading: false, errors: 0, loads: 0 };
      layer.on('loading', () => { meta.ready = false; });
      layer.on('load', () => { meta.ready = meta.warmed = true; });
      layer.on('tileerror', () => { meta.errors++; maybeFallback(meta); });
      layer.on('tileload', () => { meta.loads++; });
      R.layers[k] = layer; layer._lemonsIdx = i;
    }
    return R.layers[k];
  }
  const metaFor = i => { const f = R.frames[i]; if(!f) return null; layerFor(i); return R.meta[key(f)]; };
  /* IEM down? fall back to RainViewer once, quietly */
  let fellBack = false;
  function maybeFallback(meta){
    if(fellBack || !useIem || meta.loads > 0 || meta.errors < 4) return;
    fellBack = true;
    rvP.then(list => useFrames(list, 'NEXRAD mosaic didn’t answer, so this is RainViewer’s last ~2 hours.'));
  }

  function ensureReady(i, preloading = false){
    const layer = layerFor(i), meta = metaFor(i);
    if(!layer) return Promise.resolve(null);
    if(map.hasLayer(layer) && meta.ready) return Promise.resolve(layer);
    if(meta.promise) return meta.promise;
    meta.preloading = preloading; layer.setOpacity(0);
    meta.promise = new Promise(resolve => {
      let done = false, tiles = 0;
      const onTile = () => { tiles++; };
      const finish = ok => {
        if(done) return; done = true;
        layer.off('tileload', onTile); layer.off('load', onLoad); clearTimeout(fb);
        meta.promise = null; meta.preloading = false;
        if(ok) meta.ready = meta.warmed = true;
        /* never remove a layer from inside its own 'load' event — Leaflet still touches _map after firing it */
        queueMicrotask(() => { if(layer !== R.active && layer !== R.pending && !R.hot.has(i) && map.hasLayer(layer)){ map.removeLayer(layer); meta.ready = false; } });
        resolve(ok ? layer : null);
      };
      const onLoad = () => finish(true);
      layer.on('tileload', onTile); layer.once('load', onLoad);
      const fb = setTimeout(() => finish(tiles > 0 || meta.ready), 2600);
      if(!map.hasLayer(layer)) layer.addTo(map); else if(meta.ready) queueMicrotask(() => finish(true));
    });
    return meta.promise;
  }
  function ui(i){
    if(!R.frames.length) return;
    i = Math.max(0, Math.min(i, R.frames.length - 1));
    R.idx = R.desiredIdx = i; scrub.value = i;
    const f = R.frames[i], age = Math.round((Date.now() / 1000 - f.time) / 60);
    timeEl.textContent = i === R.frames.length - 1 ? `${timeFmt.format(new Date(f.time * 1000))}` : timeFmt.format(new Date(f.time * 1000));
    timeEl.title = `${age} min ago`;
  }
  function setHot(c){
    const next = new Set(); for(let d = -2; d <= 2; d++){ const i = c + d; if(i >= 0 && i < R.frames.length) next.add(i); }
    R.hot = next;
    for(const layer of Object.values(R.layers)){
      const i = layer._lemonsIdx, m = metaFor(i);
      if(map.hasLayer(layer) && !next.has(i) && layer !== R.active && layer !== R.pending && !m?.preloading){ map.removeLayer(layer); if(m) m.ready = false; }
    }
    if(R.tabActive) for(const i of next) if(i !== R.displayedIdx) ensureReady(i, true);
  }
  const stopPreload = () => { R.gen++; R.queue = []; R.bg = false; };
  function preload(c){
    if(!R.frames.length || !R.tabActive || document.hidden) return;
    const gen = ++R.gen; R.bg = true;
    R.queue = R.frames.map((_, i) => i).sort((a, b) => Math.abs(a - c) - Math.abs(b - c) || a - b).filter(i => i !== R.displayedIdx && !R.hot.has(i));
    let active = 0;
    const pump = () => {
      if(gen !== R.gen || R.scrubbing) return;
      while(active < R.conc && R.queue.length){
        const i = R.queue.shift(), m = metaFor(i);
        if(m?.warmed && !map.hasLayer(layerFor(i))) continue;
        active++;
        ensureReady(i, true).finally(() => { active--; if(gen === R.gen) setTimeout(pump, 0); });
      }
    };
    pump();
  }
  function cancelPending(except){
    clearTimeout(R.swapTimer); R.swapTimer = null;
    if(R.pending && R.pending !== except && R.pending !== R.active){
      const m = metaFor(R.pendingIdx);
      if(map.hasLayer(R.pending) && !R.hot.has(R.pendingIdx) && !m?.preloading){ map.removeLayer(R.pending); if(m) m.ready = false; }
    }
    if(R.pending !== except){ R.pending = null; R.pendingIdx = -1; }
  }
  function commit(i, incoming, previous, seq){
    if(seq !== R.swapSeq || R.desiredIdx !== i || R.pending !== incoming) return;
    cancelPending(incoming); R.pending = null; R.pendingIdx = -1;
    R.active = incoming; R.displayedIdx = i;
    setHot(i);
    const instant = R.scrubbing, c = incoming.getContainer?.();
    if(c) c.style.transition = instant ? 'none' : 'opacity 80ms linear';
    incoming.setOpacity(instant ? OPACITY : 0);
    if(!instant) requestAnimationFrame(() => { if(seq === R.swapSeq && incoming === R.active) incoming.setOpacity(OPACITY); });
    if(previous && previous !== incoming){
      const pi = previous._lemonsIdx;
      const drop = () => { previous.setOpacity(0); if(!R.hot.has(pi) && map.hasLayer(previous)){ map.removeLayer(previous); const m = metaFor(pi); if(m) m.ready = false; } };
      instant ? requestAnimationFrame(drop) : (R.swapTimer = setTimeout(drop, 90));
    }
    if(R.tabActive && !R.bg && !R.scrubbing) preload(i);
  }
  function load(i){
    if(!R.frames.length) return;
    i = Math.max(0, Math.min(i, R.frames.length - 1));
    const incoming = layerFor(i), meta = metaFor(i);
    if(incoming === R.active){ R.displayedIdx = i; incoming.setOpacity(OPACITY); setHot(i); return; }
    const previous = R.active, seq = ++R.swapSeq;
    cancelPending(incoming); R.pending = incoming; R.pendingIdx = i;
    if(map.hasLayer(incoming) && meta.ready) return commit(i, incoming, previous, seq);
    ensureReady(i).then(l => { if(l && seq === R.swapSeq && R.desiredIdx === i && R.pending === incoming) commit(i, incoming, previous, seq); });
  }
  function queueFrame(i){ ui(i); if(R.frameRaf) return; R.frameRaf = requestAnimationFrame(() => { R.frameRaf = 0; load(R.desiredIdx); }); }
  function showFrame(i){ ui(i); load(i); }
  function playRadar(){
    if(!R.frames.length) return;
    R.playing = true; playIcon.innerHTML = ico.pause; play.setAttribute('aria-label', 'Pause radar animation');
    const tick = () => { if(!R.playing) return; const next = (R.idx + 1) % R.frames.length; showFrame(next); R.timer = setTimeout(tick, next === R.frames.length - 1 ? 1400 : 520); };
    R.timer = setTimeout(tick, 250);
  }
  function stopRadar(){ R.playing = false; clearTimeout(R.timer); R.timer = null; playIcon.innerHTML = ico.play; play.setAttribute('aria-label', 'Play radar animation'); }
  const beginScrub = () => { if(!R.scrubbing){ R.scrubbing = true; stopPreload(); } stopRadar(); };
  const endScrub = () => { if(!R.scrubbing) return; R.scrubbing = false; showFrame(+scrub.value); preload(+scrub.value); };
  scrub.addEventListener('pointerdown', beginScrub);
  scrub.addEventListener('input', () => { beginScrub(); queueFrame(+scrub.value); });
  scrub.addEventListener('pointerup', endScrub); scrub.addEventListener('pointercancel', endScrub); scrub.addEventListener('change', endScrub);
  play.addEventListener('click', () => R.playing ? stopRadar() : playRadar());

  R.setActive = on => {
    R.tabActive = !!on;
    if(!on){ R.resumeOnTab = R.playing; if(R.playing) stopRadar(); stopPreload(); return; }
    const c = R.displayedIdx >= 0 ? R.displayedIdx : R.desiredIdx;
    if(c >= 0 && R.frames.length){ setHot(c); preload(c); }
    if(R.resumeOnTab){ R.resumeOnTab = false; playRadar(); }
    fit(true);
  };
  R.on(document, 'visibilitychange', () => {
    if(document.hidden){ R.resumeOnShow = R.playing; if(R.playing) stopRadar(); stopPreload(); return; }
    if(state.tab !== 'radar'){ R.resumeOnShow = false; return; }
    const c = R.displayedIdx >= 0 ? R.displayedIdx : R.desiredIdx;
    if(c >= 0 && R.frames.length){ setHot(c); preload(c); }
    if(R.resumeOnShow){ R.resumeOnShow = false; playRadar(); }
  });
  map.on('movestart zoomstart', () => { if(R.playing) stopRadar(); stopPreload(); for(const i of [...R.hot]) if(i !== R.displayedIdx){ const l = layerFor(i), m = metaFor(i); if(l && map.hasLayer(l) && l !== R.active && l !== R.pending){ map.removeLayer(l); if(m) m.ready = false; } } });
  map.on('moveend zoomend', () => {
    clearTimeout(R.moveTimer);
    R.moveTimer = setTimeout(() => { Object.values(R.meta).forEach(m => { m.warmed = false; }); const c = R.displayedIdx >= 0 ? R.displayedIdx : R.desiredIdx; if(c >= 0 && R.frames.length){ setHot(c); preload(c); } }, 140);
  });

  /* go: everything above is defined now */
  if(useIem) useFrames(iemFrames(), 'Six hours of NEXRAD radar · Iowa Environmental Mesonet. Basemaps © OpenStreetMap, USGS, Esri.');
  else rvP.then(list => useFrames(list, 'Last ~2 hours of radar · RainViewer. Basemaps © OpenStreetMap, USGS, Esri.'));

  /* “rain around 4:15” under the map, from Open-Meteo's 15-minute nowcast */
  fetchJSON(`https://api.open-meteo.com/v1/forecast?latitude=${loc.lat}&longitude=${loc.lon}&minutely_15=precipitation&forecast_minutely_15=24&timezone=auto&timeformat=unixtime`).then(d => {
    const el = $('#radaroutlook'); if(!el) return;
    const t = d.minutely_15?.time || [], v = d.minutely_15?.precipitation || [], now = Date.now();
    let first = null, nowWet = false;
    for(let i = 0; i < t.length; i++){
      const ms = t[i] * 1000; if(ms + 15 * 60000 < now) continue;
      if(v[i] != null && v[i] > .1){ if(ms <= now) nowWet = true; else first = ms; break; }
    }
    el.textContent = nowWet ? 'Precipitation over the spot right now.' : first ? `Next precipitation near here around ${timeFmt.format(new Date(first))}.` : 'Nothing hitting this spot in the next 6 hours.';
    refreshPager();
  }).catch(() => {});
}
