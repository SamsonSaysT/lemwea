/* Finding a place: device location, saved spots, sharing. Search lives in searchbox.js + geosearch.js. */
import { esc, store, fetchJSON, flash } from '../util.js';
import { state } from '../state.js';
import { ico } from './icons.js';

/* What a point is called. Nominatim first: it resolves incorporated suburbs (St. Clair Shores,
   Grosse Pointe) where metro-anchored geocoders just say “Detroit”. zoom=12 targets the town. */
export async function reverseName(lat, lon){
  try{
    const n = await fetchJSON(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}&zoom=12&addressdetails=1&accept-language=en`);
    const a = n.address || {};
    const name = a.city || a.town || a.village || a.hamlet || a.municipality || a.suburb || a.neighbourhood || a.county || n.name;
    if(name) return { name, admin: a.state || a.country || '' };
  }catch(e){}
  const g = await fetchJSON(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=en`);
  const name = g.locality || g.localityInfo?.administrative?.slice(-1)[0]?.name || g.city;
  return name ? { name, admin: g.principalSubdivision || g.countryName || '' } : null;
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
    try{ const n = await reverseName(lat, lon); if(n) ({ name, admin } = n); }catch(e){}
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
