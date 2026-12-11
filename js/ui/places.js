/* Finding a place: search (Open-Meteo/GeoNames + OpenStreetMap), device location, saved spots, sharing. */
import { esc, store, fetchJSON, flash } from '../util.js';
import { state } from '../state.js';
import { ico } from './icons.js';

/* ---------- search ---------- */
function normalizePlace(r, source){
  if(source === 'nominatim'){
    const a = r.address || {};
    const name = a.city || a.town || a.village || a.hamlet || a.suburb || a.county || r.name || (r.display_name || '').split(',')[0];
    return { lat: +r.lat, lon: +r.lon, name, admin: [a.state, a.country_code ? a.country_code.toUpperCase() : ''].filter(Boolean).join(', '), source: 'OpenStreetMap' };
  }
  return { lat: r.latitude, lon: r.longitude, name: r.name, admin: [r.admin1, r.admin2, r.country_code].filter(Boolean).join(', '), source: 'GeoNames' };
}
function dedupe(list){
  const seen = new Set(), out = [];
  for(const p of list){
    if(!p || !isFinite(p.lat) || !isFinite(p.lon) || !p.name) continue;
    const k = `${p.name.toLowerCase()}|${(p.admin || '').toLowerCase()}|${p.lat.toFixed(2)}|${p.lon.toFixed(2)}`;
    if(!seen.has(k)){ seen.add(k); out.push(p); }
  }
  return out.slice(0, 30);
}
export function wireSearch(input, ul, onPick){
  let deb = 0, seq = 0, places = [];
  const run = async q => {
    const mine = ++seq;
    if(q.length < 2){ ul.innerHTML = ''; return; }
    ul.innerHTML = `<li class="muted">Searching the map…</li>`;
    const enc = encodeURIComponent(q);
    const jobs = [
      fetchJSON(`https://geocoding-api.open-meteo.com/v1/search?name=${enc}&count=60&language=en&format=json`).then(d => (d.results || []).map(r => normalizePlace(r, 'om'))),
      fetchJSON(`https://geocoding-api.open-meteo.com/v1/search?name=${enc}&count=60&language=en&format=json&countryCode=US`).then(d => (d.results || []).map(r => normalizePlace(r, 'om')))
    ];
    if(q.length >= 3) jobs.push(fetchJSON(`https://nominatim.openstreetmap.org/search?q=${enc}&format=jsonv2&addressdetails=1&limit=20&countrycodes=us&accept-language=en`, {}, 10000).then(d => (d || []).map(r => normalizePlace(r, 'nominatim'))));
    const settled = await Promise.allSettled(jobs);
    if(mine !== seq || !ul.isConnected) return;
    places = dedupe(settled.flatMap(x => x.status === 'fulfilled' ? x.value : []));
    ul.innerHTML = places.length
      ? places.map((r, i) => `<li><button type="button" data-i="${i}"><span class="pname">${esc(r.name)}</span><span class="padmin">${esc(r.admin)}</span></button></li>`).join('')
      : `<li class="muted">No luck — try town + state, or a ZIP code.</li>`;
  };
  input.addEventListener('input', () => { clearTimeout(deb); deb = setTimeout(() => run(input.value.trim()), 450); });
  input.addEventListener('keydown', e => { if(e.key === 'Enter'){ clearTimeout(deb); run(input.value.trim()); } });
  ul.addEventListener('click', e => {
    const b = e.target.closest('button[data-i]'); if(!b) return;
    const r = places[+b.dataset.i]; if(r) onPick({ lat: r.lat, lon: r.lon, name: r.name, admin: r.admin });
  });
}

/* ---------- device location ---------- */
let geoSeq = 0;
export const cancelGeo = () => { geoSeq++; };
export async function geolocate(btn, errEl, onPick){
  const mine = ++geoSeq;
  const setErr = m => { if(errEl) errEl.textContent = m || ''; };
  const label = btn?.querySelector('span');
  const setLabel = t => { if(label) label.textContent = t; };
  if(!navigator.geolocation) return setErr('This browser doesn’t do location. Search instead.');
  if(!window.isSecureContext){ setErr('Location needs HTTPS — open the https:// site (or localhost).'); return; }
  try{
    const p = await navigator.permissions?.query({ name: 'geolocation' });
    if(p?.state === 'denied'){ setErr('Location is blocked for this site. Allow it in site settings, or search.'); setLabel('Location blocked'); return; }
  }catch(e){}
  setLabel('Locating…'); setErr('');
  navigator.geolocation.getCurrentPosition(async pos => {
    if(mine !== geoSeq) return;
    const { latitude: lat, longitude: lon } = pos.coords;
    let name = 'My location', admin = '';
    /* Nominatim first — it resolves incorporated suburbs (St. Clair Shores, Grosse Pointe)
       where metro-anchored geocoders just say “Detroit”. zoom=12 targets the town. */
    try{
      const n = await fetchJSON(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}&zoom=12&addressdetails=1&accept-language=en`);
      const a = n.address || {};
      name = a.city || a.town || a.village || a.hamlet || a.municipality || a.suburb || a.neighbourhood || a.county || n.name || name;
      admin = a.state || a.country || '';
    }catch(e){
      try{
        const g = await fetchJSON(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=en`);
        name = g.locality || g.localityInfo?.administrative?.slice(-1)[0]?.name || g.city || name;
        admin = g.principalSubdivision || g.countryName || '';
      }catch(_e){}
    }
    if(mine !== geoSeq) return;
    setLabel('Use my location');
    onPick({ lat, lon, name, admin });
  }, err => {
    if(mine !== geoSeq) return;
    setErr(err.code === 1 ? 'Location blocked. Allow it in site settings, or search.' : err.code === 2 ? 'Your device couldn’t find a position. Try again or search.' : 'Location timed out. Try again or search.');
    setLabel('Use my location');
  }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 300000 });
}

/* ---------- saved places ---------- */
const placeKey = p => `${String(p.name || '').toLowerCase()}|${(+p.lat).toFixed(3)}|${(+p.lon).toFixed(3)}`;
export const isSaved = p => !!p && state.savedPlaces.some(x => placeKey(x) === placeKey(p));
export function savePlace(p){
  if(!p) return;
  if(isSaved(p)){ flash('already in the lemon list'); return; }
  state.savedPlaces = [{ lat: p.lat, lon: p.lon, name: p.name, admin: p.admin || '' }, ...state.savedPlaces].slice(0, 12);
  store.set('lemons.savedPlaces', state.savedPlaces);
  flash('saved to the little lemon list');
}
export function removePlace(i){ state.savedPlaces.splice(i, 1); store.set('lemons.savedPlaces', state.savedPlaces); }
export function savedMarkup(){
  if(!state.savedPlaces.length) return '';
  return `<ul class="savedlist">${state.savedPlaces.map((p, i) => `<li>
    <button type="button" class="savedgo" data-place="${i}"><span class="pname">${esc(p.name)}</span>${p.admin ? `<span class="padmin">${esc(p.admin)}</span>` : ''}</button>
    <button type="button" class="iconbtn savedx" data-remove="${i}" aria-label="Remove ${esc(p.name)}">${ico.close}</button></li>`).join('')}</ul>`;
}
export function wireSaved(root, onPick, onChange){
  root.addEventListener('click', e => {
    const rm = e.target.closest('[data-remove]');
    if(rm){ e.stopPropagation(); removePlace(+rm.dataset.remove); onChange?.(); return; }
    const go = e.target.closest('[data-place]');
    if(go){ const p = state.savedPlaces[+go.dataset.place]; if(p) onPick(p); }
  });
}

/* ---------- share ---------- */
export function shareLink(){
  if(!state.loc) return;
  const u = new URL(location.href);
  u.search = ''; u.hash = '';
  u.searchParams.set('lat', (+state.loc.lat).toFixed(5));
  u.searchParams.set('lon', (+state.loc.lon).toFixed(5));
  u.searchParams.set('name', state.loc.name || 'Lemons spot');
  if(state.loc.admin) u.searchParams.set('admin', state.loc.admin);
  const link = u.toString();
  if(navigator.share && matchMedia('(pointer:coarse)').matches){
    navigator.share({ title: `LEMONS. · ${state.loc.name}`, url: link }).catch(() => {});
    return;
  }
  if(navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(link).then(() => flash('share link copied, smooth')).catch(() => window.prompt('Copy this link', link));
  else window.prompt('Copy this link', link);
}
