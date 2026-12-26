/* The search box: one component for the front page and the "Where to?" sheet, and the same
   box lemoncoords has. The engine is geosearch.js; this file is rows, keys and the dropdown.
     1. coordinates and pasted map links are answered on the spot
     2. everything else waits for a pause in typing, then asks Photon once
     3. Enter waits for the right answer instead of grabbing whatever was on screen */
import { store } from '../util.js';
import { state } from '../state.js';
import { reverseName } from './places.js';
import { backOpen, backClosed } from './back.js';
import { sleep, haversine, getBiasCC, setBiasCC, learnNear, hasNear, nearGuess, parseCoords, queryWords, plainWords,
  rankHits, makeHit, quickSearch, fromNominatim, fromOverpass, hitToPlace } from './geosearch.js';

const SEARCH_WAIT = 300;
const RECENT_KEY = 'lemons.recent';

/* ---------- row icons (lemoncoords' set, the ones a search can land on) ---------- */
const ICON = {
  pin: '<path d="M12 3.6a5.6 5.6 0 0 1 5.6 5.6c0 4-5.6 10.4-5.6 10.4S6.4 13.2 6.4 9.2A5.6 5.6 0 0 1 12 3.6Z"/><path d="M12 6.6v5.2M9.4 9.2h5.2"/>',
  home: '<path d="M4 11 12 4.5 20 11"/><path d="M6.2 9.6V19h11.6V9.6"/><path d="M10 19v-4.6h4V19"/>',
  food: '<path d="M7 4v7a2 2 0 0 0 2 2 2 2 0 0 0 2-2V4"/><path d="M9 13v7"/><path d="M16.5 4c-1.4 1-2 2.6-2 4.5s.7 3 2 3.4V20"/>',
  coffee: '<path d="M5.5 8h11v5.5a4.5 4.5 0 0 1-4.5 4.5H10a4.5 4.5 0 0 1-4.5-4.5Z"/><path d="M16.5 9.5h1.6a2 2 0 0 1 0 4h-1.6"/><path d="M8.5 3v2M12 3v2"/>',
  beer: '<path d="M7 7h8v12H7Z"/><path d="M15 9.5h2.2a1.8 1.8 0 0 1 0 3.6H15"/><path d="M7 7c0-2 1.6-3 4-3s4 1 4 3"/>',
  icecream: '<path d="M8 10a4 4 0 0 1 8 0"/><path d="M8 10h8l-4 9Z"/>',
  cart: '<path d="M4 5h2l2.2 9.2h8.6L19 8H7"/><path d="M9.5 18.5h.01M16 18.5h.01"/>',
  store: '<path d="M4.5 9.5 6 4.5h12l1.5 5"/><path d="M4.5 9.5a2.4 2.4 0 0 0 4.8 0 2.4 2.4 0 0 0 4.8 0 2.4 2.4 0 0 0 4.8 0"/><path d="M6 11.6V19.5h12V11.6"/>',
  gas: '<path d="M6 20V5.5A1.5 1.5 0 0 1 7.5 4h5A1.5 1.5 0 0 1 14 5.5V20"/><path d="M4.5 20h11"/><path d="M7.8 9.2h4.4"/><path d="M14 9h2.5a1.5 1.5 0 0 1 1.5 1.5v5a1.5 1.5 0 0 0 1.5 1.5"/>',
  bed: '<path d="M3.5 18v-9"/><path d="M3.5 12.5h17V18"/><path d="M20.5 18v-2"/><path d="M6.8 12.5V9.5h11a3 3 0 0 1 3 3"/><path d="M8.5 9.5h4"/>',
  tent: '<path d="M12 4.5 3.5 19h17Z"/><path d="M12 4.5V19"/><path d="M8.4 19l3.6-6 3.6 6"/>',
  parking: '<path d="M5 4.5h14v15H5Z"/><path d="M10 16V8.5h3.2a2.6 2.6 0 0 1 0 5.2H10"/>',
  plane: '<path d="M2.5 13.5 21 6.5l-4 9-4.5-1.3-3 4.3-1-3.6Z"/><path d="M12.5 14.2 21 6.5"/>',
  train: '<path d="M6.5 4.5h11v10h-11Z"/><path d="M6.5 9.5h11"/><path d="M8.5 19l1.6-3M15.5 19l-1.6-3"/><path d="M6 17h12"/><path d="M9.5 12h.01M14.5 12h.01"/>',
  bus: '<path d="M4.5 5.5h15v10h-15Z"/><path d="M4.5 10.5h15"/><path d="M6.5 15.5v2.5h2v-2.5M15.5 15.5v2.5h2v-2.5"/><path d="M7.5 13h.01M16.5 13h.01"/>',
  tree: '<path d="M12 3.5 6.5 12h11Z"/><path d="M12 8 8.5 15.5h7Z"/><path d="M12 15.5V20"/><path d="M9.5 20h5"/>',
  mountain: '<path d="M2.5 18.5 9 7l4 6.5 2.2-3L21.5 18.5Z"/><path d="M9 7l2.4 4.2"/>',
  wave: '<path d="M3 15c1.8-2 3.6-2 5.4 0s3.6 2 5.4 0 3.6-2 5.4 0"/><path d="M3 19c1.8-2 3.6-2 5.4 0s3.6 2 5.4 0 3.6-2 5.4 0"/><path d="M15.5 9.5a2.6 2.6 0 1 0 0-5.2 2.6 2.6 0 0 0 0 5.2Z"/>',
  hike: '<path d="M13.5 6.2a1.7 1.7 0 1 0 0-3.4 1.7 1.7 0 0 0 0 3.4Z"/><path d="M12.5 20l1-5.5-2.5-2.5.8-4 3.2 2 2.5 1"/><path d="M11.8 12 8.5 14l-1.5 6"/><path d="M6 4.5V20"/>',
  ball: '<path d="M12 20.2a8.2 8.2 0 1 0 0-16.4 8.2 8.2 0 0 0 0 16.4Z"/><path d="M12 3.8v16.4"/><path d="M4.4 8.5c4 2.4 11.2 2.4 15.2 0"/><path d="M4.4 15.5c4-2.4 11.2-2.4 15.2 0"/>',
  gym: '<path d="M4 9v6M7 7v10M17 7v10M20 9v6"/><path d="M7 12h10"/>',
  cross: '<path d="M9.5 3.5h5v6h6v5h-6v6h-5v-6h-6v-5h6Z"/>',
  bank: '<path d="M3.5 9.5 12 4.5l8.5 5"/><path d="M5.5 9.5V17M10 9.5V17M14 9.5V17M18.5 9.5V17"/><path d="M3.5 19.5h17"/>',
  anchor: '<path d="M12 5v14"/><circle cx="12" cy="4.5" r="2.2"/><path d="M5 11H3.5M19 11h1.5"/><path d="M5 13c0 4 3 7 7 7s7-3 7-7"/><path d="m5 13-2 2M19 13l2 2"/>',
  police: '<path d="M12 3.5 19 6v5.5c0 4.3-2.8 7.2-7 9-4.2-1.8-7-4.7-7-9V6Z"/><path d="m12 8 1.1 2.2 2.4.4-1.7 1.7.4 2.4-2.2-1.1-2.2 1.1.4-2.4-1.7-1.7 2.4-.4Z"/>',
  music: '<path d="M9.5 17.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z"/><path d="M12 15V5l7-1.5v10"/><path d="M19 13.5a2.5 2.5 0 1 0 0-5"/>',
  camera: '<path d="M4 8h3.5l1.5-2.5h6L16.5 8H20v11H4Z"/><path d="M12 16.6a3.4 3.4 0 1 0 0-6.8 3.4 3.4 0 0 0 0 6.8Z"/>',
  flag: '<path d="M6 20V4"/><path d="M6 5h11l-2 3.5L17 12H6"/>'
};
const KIND_ICON = {
  food:['restaurant','fast_food','food_court','deli'], coffee:['cafe','bakery'], beer:['bar','pub','biergarten','brewery','nightclub'],
  icecream:['ice_cream'], cart:['supermarket','convenience','greengrocer'], gas:['fuel','charging_station'],
  bed:['hotel','motel','guest_house','hostel','apartment'], tent:['camp_site','caravan_site','camp_pitch'], parking:['parking'],
  plane:['aerodrome','terminal'], train:['station','halt'], bus:['bus_station','bus_stop'],
  tree:['park','nature_reserve','garden','forest','wood','protected_area'], mountain:['peak','ridge','mountain_range'],
  wave:['beach','water','lake','bay','reservoir','river'], hike:['trailhead','path','footway','track'],
  ball:['stadium','sports_centre','pitch','sports_hall'], gym:['fitness_centre'], cross:['hospital','clinic','pharmacy','doctors'],
  bank:['bank','atm','townhall','courthouse','museum','university','college','school','library'], anchor:['marina','slipway','boatyard'],
  police:['police'], music:['theatre','music_venue','cinema','events_venue'], camera:['attraction','viewpoint','artwork'], flag:['golf_course']
};
const ICON_OF = {};
for(const [name, list] of Object.entries(KIND_ICON)) for(const v of list) ICON_OF[v] = name;
const svg = (d, size = 17) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const CLOCK = svg('<circle cx="12" cy="12" r="7.8"/><path d="M12 7.8V12l3 1.9"/>');
const HERE = svg('<path d="M20 4 3.8 10.6l7 2.6 2.6 7L20 4Z"/>');
const GLASS = `<svg class="searchglass" viewBox="0 0 24 24" width="19" height="19" fill="none" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.2" stroke="currentColor" stroke-width="1.9"/><path d="m15.2 15.2 5 5" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>`;
const CROSS = `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>`;
function hitIcon(h){
  if(h.recent) return CLOCK;
  if(h.locate) return HERE;
  if(ICON_OF[h.osm]) return svg(ICON[ICON_OF[h.osm]]);
  if(h.osm && h.isPlace && /shop|store|mall/.test(h.osm)) return svg(ICON.store);
  if(h.housenumber && !h.isPlace) return svg(ICON.home);
  return svg(ICON.pin);
}

/* ---------- rows ---------- */
function fmtFar(near, h){
  if(!near || (near.src !== 'gps' && near.src !== 'loc')) return '';
  const m = haversine(near, h), mi = m / 1609.344, cc = getBiasCC();
  if(m > 1.6e6 || (near.src === 'loc' && m < 120)) return '';      // the spot already on screen needs no "0 ft"
  if(cc && !['us','gb','lr','mm'].includes(cc)) return m < 950 ? `${Math.round(m / 10) * 10} m` : `${m < 9500 ? (m / 1000).toFixed(1) : Math.round(m / 1000)} km`;
  return mi < .1 ? `${Math.round(m * 3.28084 / 10) * 10} ft` : `${mi < 9.5 ? mi.toFixed(1) : Math.round(mi).toLocaleString()} mi`;
}
function paintName(el, name, q){
  const typed = queryWords(q || '');
  String(name).split(/(\s+)/).forEach(part => {
    const w = plainWords(part)[0];
    if(w && typed.some(t => w.startsWith(t))){ const b = document.createElement('b'); b.textContent = part; el.append(b); }
    else el.append(part);
  });
}
function hitRow(h, i, { q, near, listId, pick }){
  const li = document.createElement('li'), b = document.createElement('button');
  li.setAttribute('role', 'presentation');
  b.type = 'button'; b.className = 'hit'; b.id = `${listId}-${i}`; b.tabIndex = -1;
  b.setAttribute('role', 'option'); b.setAttribute('aria-selected', 'false');
  const icon = document.createElement('span'); icon.className = 'hiticon'; icon.innerHTML = hitIcon(h);
  const text = document.createElement('span');
  const name = document.createElement('span'); name.className = 'hitname'; paintName(name, h.name, q);
  const sub = document.createElement('span'); sub.className = 'hitsub';
  const plainKind = ['place','address','yes','street',''].includes(h.kind || '') || h.kind === String(h.name).toLowerCase() ? '' : h.kind[0].toUpperCase() + h.kind.slice(1);
  sub.textContent = h.approx ? `${h.ctx ? h.ctx + '. ' : ''}Street only, no house number` : [plainKind, h.ctx].filter(Boolean).join(' · ');
  text.append(name); if(sub.textContent) text.append(sub);
  const far = document.createElement('span'); far.className = 'hitfar'; far.textContent = h.far ?? (h.locate ? '' : fmtFar(near, h));
  b.append(icon, text, far);
  /* keep the keyboard focus in the box so a tap never loses to a blur */
  b.addEventListener('pointerdown', e => { if(e.pointerType === 'mouse') e.preventDefault(); });
  b.addEventListener('click', () => pick(h));
  li.append(b);
  return li;
}

/* ---------- recents ---------- */
function recents(){
  const r = store.get(RECENT_KEY, []);
  return Array.isArray(r) ? r.filter(x => isFinite(x.lat) && isFinite(x.lon) && x.name) : [];
}
function rememberHit(h){
  if(h.exact || h.locate || !h.name) return;
  const keep = { name: h.name, ctx: h.ctx, lat: h.lat, lon: h.lon, kind: h.kind, osm: h.osm, housenumber: h.housenumber,
    address: h.address, city: h.city, state: h.state, postcode: h.postcode, country: h.country, isPlace: !!h.isPlace, cc: h.cc };
  store.set(RECENT_KEY, [keep, ...recents().filter(r => r.name !== h.name || haversine(r, h) > 250)].slice(0, 6));
}

/* Where search leans: the forecast on screen, then the best guess at where they are. */
function biasPoint(){
  if(state.loc) return { lat: +state.loc.lat, lon: +state.loc.lon, cc: getBiasCC(), src: 'loc' };
  return nearGuess();
}

/* ---------- one search box ----------
   `ui` hands over the elements; everything about behavior lives here. */
const searchMemo = new Map();
function makeSearch(ui){
  let timer = 0, ac = null, pool = [], shown = [], shownFor = '', at = -1, wantEnter = false;

  const say = text => { ui.note.textContent = text || ''; };
  const busy = on => ui.busy(on);
  function openState(on){ ui.input.setAttribute('aria-expanded', String(!!on && shown.length > 0)); ui.open(!!on); }
  function mark(i){
    const rows = [...ui.list.querySelectorAll('.hit')];
    rows.forEach((r, n) => { r.classList.toggle('on', n === i); r.setAttribute('aria-selected', String(n === i)); });
    at = i;
    if(rows[i]){ ui.input.setAttribute('aria-activedescendant', rows[i].id); rows[i].scrollIntoView({ block: 'nearest' }); }
    else ui.input.removeAttribute('aria-activedescendant');
  }
  function show(hits, { q = '', settling = false, deep = false, near = null } = {}){
    shown = hits;
    ui.list.innerHTML = '';
    ui.list.classList.toggle('settling', settling);
    hits.forEach((h, i) => ui.list.append(hitRow(h, i, { q, near, listId: ui.list.id, pick })));
    mark(-1);
    ui.foot.hidden = !deep;
    openState(hits.length || ui.note.textContent || deep);
  }
  function pick(h){
    if(h.act){ h.act(); return; }
    setBiasCC(h.cc);
    rememberHit(h);
    stop(true);
    ui.pick(h);
  }
  function stop(clear){
    clearTimeout(timer); timer = 0;
    if(ac){ ac.abort(); ac = null; }
    wantEnter = false; busy(false);
    if(clear){ pool = []; shown = []; shownFor = ''; at = -1; say(''); ui.list.innerHTML = ''; ui.foot.hidden = true; openState(false); }
  }
  function idle(){
    stop(true);
    const rows = ui.idle();
    ui.label.hidden = !rows.some(r => r.recent);
    if(rows.length) show(rows, { near: ui.near() });
  }

  /* answered on the spot, no network */
  function instant(q){
    const p = parseCoords(q);
    if(p){
      say('');
      show([{ lat: p.lat, lon: p.lon, name: `${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}`, kind: '', ctx: 'the forecast for exactly this point', exact: true }], { near: ui.near() });
      return true;
    }
    if(/^https?:\/\//i.test(q)){
      say(/goo\.gl|maps\.apple\/p|a\.co/i.test(q)
        ? 'Short map links hide the coordinates. Open it, then copy the full link or the coordinates.'
        : 'No coordinates in that link. Try the name of the place.');
      show([]);
      return true;
    }
    return false;
  }

  const memoKey = (q, near) => q.toLowerCase() + '|' + (near ? `${near.lat.toFixed(1)},${near.lon.toFixed(1)},${near.rough ? 1 : 0}` : '');
  function type(){
    const q = ui.input.value.trim();
    ui.typed(q);
    stop(false);
    ui.label.hidden = true;
    if(!q){ idle(); return; }
    if(instant(q)){ shownFor = q; return; }
    if(q.length < 2){ stop(true); return; }
    const near = ui.near(), memo = searchMemo.get(memoKey(q, near));
    say('');
    if(memo){ pool = memo; settle(q, near, rankHits(memo, q, near)); return; }
    /* while the real answer is on its way, keep only what still fits */
    const keep = shownFor ? rankHits(pool, q, near).filter(h => h.fit > .9).slice(0, ui.limit) : [];
    show(keep, { q, near, settling: !!keep.length });
    shownFor = '';
    busy(true);
    timer = setTimeout(() => run(q), SEARCH_WAIT);
  }

  async function run(q){
    const mine = ac = new AbortController();
    const live = () => ac === mine && !mine.signal.aborted;
    await Promise.race([learnNear(), sleep(hasNear() ? 0 : 700)]);
    if(!live()) return;
    const near = ui.near();
    const { found, down } = await quickSearch(q, near, mine.signal);
    if(!live()) return;
    pool = found;
    if(!down){
      searchMemo.set(memoKey(q, near), found);
      if(searchMemo.size > 40) searchMemo.delete(searchMemo.keys().next().value);
    }
    ac = null;
    settle(q, near, rankHits(found, q, near), { down });
  }

  function settle(q, near, hits, { down = false, last = false } = {}){
    busy(false);
    shownFor = q;
    const top = hits.slice(0, ui.limit);
    if(!top.length) say(down ? 'Live search isn\u2019t answering right now.' : last ? 'Still nothing. Try a nearby town or a ZIP code.' : 'Nothing by that name. Check the spelling or add the town.');
    else say('');
    show(top, { q, near, deep: !last && q.length > 2 });
    ui.deep.textContent = !top.length && down ? 'try the backup search' : 'search more places';
    if(wantEnter){ wantEnter = false; if(top.length && top[0].strong) pick(top[0]); else if(!top.length && !last) deeper(); }
  }

  async function deeper(){
    const q = ui.input.value.trim();
    if(q.length < 2) return;
    stop(false);
    const mine = ac = new AbortController(), near = ui.near();
    ui.deep.disabled = true; ui.deep.textContent = 'looking harder\u2026';
    busy(true);
    const got = await Promise.allSettled([fromNominatim(q, near, mine.signal), fromOverpass(q, near, mine.signal)]);
    ui.deep.disabled = false;
    if(ac !== mine) return;
    ac = null;
    pool = pool.concat(got.flatMap(r => r.status === 'fulfilled' ? r.value : []));
    settle(q, near, rankHits(pool, q, near), { last: true, down: got.every(r => r.status === 'rejected') });
  }

  ui.input.addEventListener('input', type);
  ui.input.addEventListener('focus', () => { learnNear(); ui.focus(); if(!ui.input.value.trim()) idle(); else if(!shown.length) type(); });
  ui.input.addEventListener('keydown', e => {
    if(e.isComposing) return;
    if(e.key === 'ArrowDown' || e.key === 'ArrowUp'){
      if(!shown.length) return;
      e.preventDefault();
      mark(at < 0 ? (e.key === 'ArrowDown' ? 0 : shown.length - 1) : (at + (e.key === 'ArrowDown' ? 1 : -1) + shown.length) % shown.length);
    }else if(e.key === 'Escape'){
      if(!shown.length && !ui.input.value) return;
      e.preventDefault(); e.stopPropagation();
      if(ui.input.getAttribute('aria-expanded') === 'true' && shown.length){ ui.list.innerHTML = ''; shown = []; ui.foot.hidden = true; openState(false); }
      else{ ui.input.value = ''; ui.typed(''); stop(true); }
    }else if(e.key === 'Enter'){
      e.preventDefault();
      const q = ui.input.value.trim();
      if(!q) return;
      if(at >= 0 && shown[at]) pick(shown[at]);
      else if(shownFor === q && shown.length) pick(shown[0]);
      else if(shownFor === q) deeper();
      else wantEnter = true;              /* still looking: answer for what was typed, not before */
    }
  });
  ui.deep.addEventListener('click', deeper);
  return { reset(){ ui.input.value = ''; ui.typed(''); stop(true); }, close(){ stop(false); openState(false); }, idle };
}

/* ---------- mounting ----------
   host: an empty element that becomes the box.
   onPick({lat, lon, name, admin}) · onHere(): "use my location", offered while the box has the screen
   takeover: the element that steps aside on a phone, so results never hide under the keyboard
   inline: results sit in the page under the field instead of floating over it (the sheet) */
let boxes = 0;
export function mountSearch(host, { onPick, onHere = null, takeover = null, inline = false, limit = 7 } = {}){
  const id = `hits${++boxes}`;
  host.classList.add('searchbox'); host.classList.toggle('inline', inline);
  host.setAttribute('role', 'search');
  host.innerHTML = `<div class="searchline">
      <div class="searchfield">${GLASS}
        <input type="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="search"
          placeholder="Search a place or address" aria-label="Search a city, ZIP code, address, place or coordinates"
          role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="${id}">
        <button class="searchclear" type="button" aria-label="Clear search" hidden>${CROSS}</button>
      </div>
      <button class="searchcancel" type="button">cancel</button>
    </div>
    <div class="searchdrop" hidden>
      <div class="hitlabel" hidden><span>recent</span><button type="button">clear</button></div>
      <ul class="hits" id="${id}" role="listbox" aria-label="Search results"></ul>
      <p class="hitnote" aria-live="polite"></p>
      <div class="hitfoot" hidden><button type="button">search more places</button></div>
    </div>`;
  const q = s => host.querySelector(s);
  const input = q('input'), field = q('.searchfield'), drop = q('.searchdrop'), clear = q('.searchclear');
  const taken = () => !!takeover && takeover.classList.contains('searching');
  const leave = () => { takeover?.classList.remove('searching'); document.body.classList.remove('searching'); backClosed(backOut); };
  const backOut = () => { box.reset(); input.blur(); leave(); };      // the phone's back button = cancel

  const box = makeSearch({
    input, list: q('.hits'), note: q('.hitnote'), deep: q('.hitfoot button'), foot: q('.hitfoot'), label: q('.hitlabel'), limit,
    near: biasPoint,
    open(on){ drop.hidden = !on; },
    busy(on){ field.classList.toggle('busy', on); },
    typed(text){ clear.hidden = !text; },
    focus(){
      if(!takeover || !matchMedia('(max-width:600px)').matches) return;
      takeover.classList.add('searching'); document.body.classList.add('searching'); backOpen(backOut);
      requestAnimationFrame(() => window.scrollTo(0, 0));
    },
    idle(){
      const list = recents().map(r => makeHit({ ...r, recent: true }));
      /* on a wide screen the big button is already in view, so don't open an empty list */
      if(!taken() || !onHere) return list;
      return [{ name: 'Right here', kind: '', ctx: 'use my location', locate: true, act(){ box.reset(); input.blur(); leave(); onHere(); } }, ...list];
    },
    async pick(h){
      input.blur(); leave();
      if(!h.exact){ onPick(hitToPlace(h)); return; }
      /* bare coordinates: borrow the town's name for the header */
      const n = await Promise.race([reverseName(h.lat, h.lon).catch(() => null), sleep(2500)]);
      onPick({ lat: h.lat, lon: h.lon, name: n?.name || h.name, admin: n?.admin || '' });
    }
  });
  clear.addEventListener('click', () => { box.reset(); input.focus(); box.idle(); });
  q('.searchcancel').addEventListener('click', () => { box.reset(); input.blur(); leave(); });
  q('.hitlabel button').addEventListener('click', () => { store.set(RECENT_KEY, []); box.idle(); });
  if(!inline){
    const away = e => {
      if(!host.isConnected){ document.removeEventListener('pointerdown', away); leave(); return; }
      if(drop.hidden || taken()) return;
      if(!host.contains(e.target)) box.close();
    };
    document.addEventListener('pointerdown', away);
  }
  return { input, reset: box.reset, leave };
}
