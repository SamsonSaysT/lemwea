/* The search engine, the same one lemoncoords runs: places and street addresses, as you type.
   Photon answers fast and forgives half-typed words. The Census fills in U.S. house numbers,
   which OpenStreetMap is patchy on. Nominatim and Overpass are slower and only run when asked.
   Results that match what was typed always beat results that are merely close.
   No DOM in here apart from the Census JSONP tag; the box itself lives in searchbox.js. */
import { store } from '../util.js';

const NOM = 'https://nominatim.openstreetmap.org';
const PHOTON = 'https://photon.komoot.io/api';
const OVERPASS = 'https://overpass-api.de/api/interpreter';

export const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
export function haversine(a, b){
  const R = 6371000, r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/* ---------- where to lean ----------
   A rough anchor from the browser's time zone, so the very first search already knows what
   continent you're on. No permission prompt, no network call. It's only a hint: most Windows
   PCs in the eastern U.S. just say "New York". */
const TZ_ANCHORS = {
  'America/Detroit':[42.33,-83.05,'us'], 'America/New_York':[40.71,-74.01,'us'],
  'America/Chicago':[41.88,-87.63,'us'], 'America/Denver':[39.74,-104.99,'us'],
  'America/Phoenix':[33.45,-112.07,'us'], 'America/Los_Angeles':[34.05,-118.24,'us'],
  'America/Anchorage':[61.22,-149.90,'us'], 'Pacific/Honolulu':[21.31,-157.86,'us'],
  'America/Indiana/Indianapolis':[39.77,-86.16,'us'], 'America/Kentucky/Louisville':[38.25,-85.76,'us'],
  'America/Boise':[43.62,-116.20,'us'], 'America/Toronto':[43.65,-79.38,'ca'],
  'America/Vancouver':[49.28,-123.12,'ca'], 'America/Edmonton':[53.55,-113.49,'ca'],
  'America/Winnipeg':[49.90,-97.14,'ca'], 'America/Halifax':[44.65,-63.58,'ca'],
  'America/St_Johns':[47.56,-52.71,'ca'], 'America/Mexico_City':[19.43,-99.13,'mx'],
  'Europe/London':[51.51,-0.13,'gb'], 'Europe/Dublin':[53.35,-6.26,'ie'],
  'Europe/Paris':[48.86,2.35,'fr'], 'Europe/Berlin':[52.52,13.40,'de'],
  'Europe/Madrid':[40.42,-3.70,'es'], 'Europe/Rome':[41.90,12.50,'it'],
  'Europe/Amsterdam':[52.37,4.90,'nl'], 'Europe/Brussels':[50.85,4.35,'be'],
  'Europe/Zurich':[47.38,8.54,'ch'], 'Europe/Vienna':[48.21,16.37,'at'],
  'Europe/Stockholm':[59.33,18.07,'se'], 'Europe/Oslo':[59.91,10.75,'no'],
  'Europe/Copenhagen':[55.68,12.57,'dk'], 'Europe/Helsinki':[60.17,24.94,'fi'],
  'Europe/Warsaw':[52.23,21.01,'pl'], 'Europe/Prague':[50.08,14.44,'cz'],
  'Europe/Lisbon':[38.72,-9.14,'pt'], 'Europe/Athens':[37.98,23.73,'gr'],
  'Europe/Moscow':[55.76,37.62,'ru'], 'Europe/Istanbul':[41.01,28.98,'tr'],
  'Asia/Tokyo':[35.68,139.69,'jp'], 'Asia/Seoul':[37.57,126.98,'kr'],
  'Asia/Shanghai':[31.23,121.47,'cn'], 'Asia/Hong_Kong':[22.32,114.17,'hk'],
  'Asia/Singapore':[1.35,103.82,'sg'], 'Asia/Bangkok':[13.76,100.50,'th'],
  'Asia/Jakarta':[-6.21,106.85,'id'], 'Asia/Manila':[14.60,120.98,'ph'],
  'Asia/Kolkata':[19.08,72.88,'in'], 'Asia/Dubai':[25.20,55.27,'ae'],
  'Asia/Jerusalem':[31.77,35.21,'il'], 'Australia/Sydney':[-33.87,151.21,'au'],
  'Australia/Melbourne':[-37.81,144.96,'au'], 'Australia/Brisbane':[-27.47,153.03,'au'],
  'Australia/Perth':[-31.95,115.86,'au'], 'Pacific/Auckland':[-36.85,174.76,'nz'],
  'America/Sao_Paulo':[-23.55,-46.63,'br'], 'America/Argentina/Buenos_Aires':[-34.60,-58.38,'ar'],
  'America/Bogota':[4.71,-74.07,'co'], 'America/Lima':[-12.05,-77.04,'pe'],
  'America/Santiago':[-33.45,-70.67,'cl'], 'Africa/Johannesburg':[-26.20,28.05,'za'],
  'Africa/Lagos':[6.52,3.38,'ng'], 'Africa/Cairo':[30.04,31.24,'eg'],
  'Africa/Nairobi':[-1.29,36.82,'ke']
};
function tzAnchor(){
  try{
    const a = TZ_ANCHORS[Intl.DateTimeFormat().resolvedOptions().timeZone];
    if(a) return { lat: a[0], lon: a[1], cc: a[2] };
  }catch(e){}
  return null;
}
let biasCC = (tzAnchor() || {}).cc || '';
export const getBiasCC = () => biasCC;
export const setBiasCC = cc => { if(cc) biasCC = cc; };

/* Best guess at where they are: a real location (only if they already allowed it, never a
   prompt), then wherever they last were, then the time zone, marked rough so nothing trusts it. */
const NEAR_KEY = 'lemons.near';
const NEAR_RANK = { last: 1, pick: 2, gps: 3 };
let nearMe = null, nearJob = null;
export function setNear(n){
  if(!n || !isFinite(n.lat) || !isFinite(n.lon)) return;
  if(nearMe && NEAR_RANK[nearMe.src] > NEAR_RANK[n.src]) return;
  nearMe = n;
  if(n.cc) biasCC = n.cc;
  if(n.src !== 'last') store.set(NEAR_KEY, { lat: +n.lat.toFixed(2), lon: +n.lon.toFixed(2), cc: biasCC });
}
export function learnNear(){
  if(nearJob) return nearJob;
  const last = store.get(NEAR_KEY);
  if(last) setNear({ ...last, src: 'last' });
  nearJob = (async () => {
    const perm = await navigator.permissions?.query({ name: 'geolocation' });
    if(perm?.state !== 'granted') return;
    const pos = await new Promise((res, rej) => navigator.geolocation.getCurrentPosition(res, rej,
      { enableHighAccuracy: false, maximumAge: 15 * 60 * 1000, timeout: 6000 }));
    setNear({ lat: pos.coords.latitude, lon: pos.coords.longitude, cc: biasCC, src: 'gps' });
  })().catch(() => {});
  return nearJob;
}
export const hasNear = () => !!nearMe;
export function nearGuess(){
  if(nearMe) return nearMe;
  const tz = tzAnchor();
  return tz ? { ...tz, src: 'tz', rough: true } : null;
}

/* ---------- names ---------- */
export const ABBR = {
  'Alabama':'AL','Alaska':'AK','Arizona':'AZ','Arkansas':'AR','California':'CA','Colorado':'CO',
  'Connecticut':'CT','Delaware':'DE','Florida':'FL','Georgia':'GA','Hawaii':'HI','Idaho':'ID',
  'Illinois':'IL','Indiana':'IN','Iowa':'IA','Kansas':'KS','Kentucky':'KY','Louisiana':'LA',
  'Maine':'ME','Maryland':'MD','Massachusetts':'MA','Michigan':'MI','Minnesota':'MN',
  'Mississippi':'MS','Missouri':'MO','Montana':'MT','Nebraska':'NE','Nevada':'NV',
  'New Hampshire':'NH','New Jersey':'NJ','New Mexico':'NM','New York':'NY',
  'North Carolina':'NC','North Dakota':'ND','Ohio':'OH','Oklahoma':'OK','Oregon':'OR',
  'Pennsylvania':'PA','Rhode Island':'RI','South Carolina':'SC','South Dakota':'SD',
  'Tennessee':'TN','Texas':'TX','Utah':'UT','Vermont':'VT','Virginia':'VA','Washington':'WA',
  'West Virginia':'WV','Wisconsin':'WI','Wyoming':'WY','District of Columbia':'DC',
  'Ontario':'ON','Quebec':'QC','British Columbia':'BC','Alberta':'AB','Manitoba':'MB',
  'Saskatchewan':'SK','Nova Scotia':'NS','New Brunswick':'NB','Newfoundland and Labrador':'NL',
  'Prince Edward Island':'PE'
};
const SHORT_COUNTRY = { 'United States':'USA', 'United Kingdom':'UK' };
const KINDS = { house:'address', street:'street', locality:'area', district:'district', city:'city', county:'county', state:'state', country:'country', other:'place' };
function prettyKind(pr){
  const v = (pr.osm_value || '').replace(/_/g, ' ');
  if(v && !['yes','residential','house','detached','apartments','administrative'].includes(v)) return v;
  if(pr.housenumber) return 'address';
  return KINDS[pr.type] || 'place';
}
const STATE_TOKEN = new RegExp('\\b(' + Object.values(ABBR).join('|') + '|' + Object.keys(ABBR).join('|') + ')\\b', 'i');
const titleCase = s => String(s).toLowerCase().replace(/\b([a-z])/g, m => m.toUpperCase());
export const leadingNumber = q => (q.match(/^\s*(\d{1,6})\b/) || [])[1] || '';

/* ---------- network ---------- */
async function fetchJsonTimed(url, timeoutMs = 4200){
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try{
    const r = await fetch(url, { signal: ac.signal });
    if(!r.ok) throw new Error(`http ${r.status}`);
    return await r.json();
  }finally{ clearTimeout(timer); }
}
/* One queue for every public Nominatim call, so the whole app stays below the public
   service's one-request-per-second ceiling. */
let nominatimChain = Promise.resolve(), lastNominatimAt = 0;
export function queuedNominatimJson(url, timeoutMs = 4600){
  const job = nominatimChain.then(async () => {
    const wait = Math.max(0, 1100 - (Date.now() - lastNominatimAt));
    if(wait) await sleep(wait);
    lastNominatimAt = Date.now();
    return fetchJsonTimed(url, timeoutMs);
  });
  nominatimChain = job.catch(() => null);
  return job;
}

/* ---------- coordinates, answered on the spot ---------- */
/* 42.5013, -82.9066  ·  42.5013 -82.9066  ·  and inside any map link that carries them */
function parseDecimal(text){
  const pair = '(-?\\d{1,3}(?:\\.\\d+)?)[,\\s/]+\\s*(-?\\d{1,3}(?:\\.\\d+)?)';
  const tries = [
    /!3d(-?\d{1,3}\.\d+)!4d(-?\d{1,3}\.\d+)/,
    new RegExp('[?&](?:q|ll|query|destination|daddr|center|coordinate|sll|saddr)=' + pair),
    new RegExp('^geo:' + pair, 'i'),
    new RegExp('@' + pair),
    new RegExp('^' + pair + '$')
  ];
  if(/%2c|%20/i.test(text)){ try{ text = decodeURIComponent(text); }catch(e){} }
  /* two bare whole numbers are a store or a street, not a spot: "7 11" */
  if(/^\d{1,3}[\s/]+\d{1,3}$/.test(text)) return null;
  for(const re of tries){
    const m = text.match(re);
    if(m){
      const lat = parseFloat(m[1]), lon = parseFloat(m[2]);
      if(Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && !(lat === 0 && lon === 0)) return { lat, lon };
    }
  }
  return null;
}
/* 42°27'38.3"N 82°52'59.0"W */
function parseDMS(text){
  const one = "(\\d{1,3})\\s*[°d:\\s]\\s*(\\d{1,2})\\s*['\u2032m:\\s]\\s*([\\d.]+)\\s*[\"\u2033s]?\\s*([NSEW])";
  const m = text.toUpperCase().match(new RegExp(one + '[,\\s]+' + one, 'i'));
  if(!m) return null;
  const dec = (d, mi, s, h) => { const v = (+d) + (+mi) / 60 + (+s) / 3600; return (h === 'S' || h === 'W') ? -v : v; };
  const a = dec(m[1], m[2], m[3], m[4]), b = dec(m[5], m[6], m[7], m[8]);
  const latFirst = 'NS'.includes(m[4]);
  const lat = latFirst ? a : b, lon = latFirst ? b : a;
  if(Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { lat, lon };
}
/* everything a compass app, handheld GPS or Wikipedia prints:
   42.5013° N, 82.9066° W  ·  N42 30.078 W82 54.396  ·  42°30'5" N 82°54'23" W */
function parseHemi(text){
  const t = text.toUpperCase().replace(/[\u00ba\u02da]/g, '\u00b0').replace(/[\u2019\u2032]/g, "'")
    .replace(/[\u201d\u2033]|''/g, '"').replace(/\b(LATITUDE|LONGITUDE|LAT|LONG|LON|LNG)\b[:=]?/g, ' ').trim();
  if(!/^[\d\s.,\u00b0'":NSEW]+$/.test(t)) return null;
  const letters = t.match(/[NSEW]/g);
  if(!letters || letters.length !== 2) return null;
  const parts = /^[NSEW]/.test(t) ? [...t.matchAll(/([NSEW])([^NSEW]*)/g)].map(m => [m[1], m[2]])
    : [...t.matchAll(/([^NSEW]*)([NSEW])/g)].map(m => [m[2], m[1]]);
  let lat = null, lon = null, precise = /\u00b0/.test(t);
  for(const [h, body] of parts){
    const n = (body.match(/\d+(?:\.\d+)?/g) || []);
    if(!n.length || n.length > 3 || +n[1] >= 60 || +n[2] >= 60) return null;
    if(n.length > 1 || n[0].includes('.')) precise = true;
    const v = (+n[0] + (+n[1] || 0) / 60 + (+n[2] || 0) / 3600) * (h === 'S' || h === 'W' ? -1 : 1);
    if(h === 'N' || h === 'S') lat = v; else lon = v;
  }
  /* "50 N 100 W" is a street address in Utah */
  if(!precise || lat === null || lon === null || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { lat, lon };
}
export function parseCoords(text){
  text = String(text || '').trim();
  return text ? (parseDecimal(text) || parseHemi(text) || parseDMS(text)) : null;
}

/* ---------- matching ---------- */
const SAME_WORD = {
  street:'st', saint:'st', avenue:'ave', av:'ave', road:'rd', drive:'dr', boulevard:'blvd',
  highway:'hwy', lane:'ln', court:'ct', place:'pl', parkway:'pkwy', mount:'mt', mountain:'mt',
  mtn:'mt', fort:'ft', north:'n', south:'s', east:'e', west:'w', center:'ctr', centre:'ctr',
  route:'rt', rte:'rt', township:'twp'
};
const FILLER = new Set(['the','near','me','in','at','of','a','to','by','nearby','closest','nearest']);
const STREET_WORD = new Set(['st','ave','rd','dr','blvd','hwy','ln','ct','pl','pkwy','way','trl','ter','cir','rt']);
export function plainWords(text){
  return String(text || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/['\u2019.]/g, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean).map(w => SAME_WORD[w] || w);
}
export function queryWords(q){
  const all = plainWords(q), kept = all.filter(w => !FILLER.has(w));
  return kept.length ? kept : all;
}
function editsWithin(a, b, max){
  if(Math.abs(a.length - b.length) > max) return false;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for(let i = 1; i <= a.length; i++){
    const row = [i]; let low = i;
    for(let j = 1; j <= b.length; j++){
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if(row[j] < low) low = row[j];
    }
    if(low > max) return false;
    prev = row;
  }
  return prev[b.length] <= max;
}
function wordFit(typed, word){
  if(typed === word) return 1;
  if(word.startsWith(typed)) return .94;
  if(/^\d/.test(typed)) return 0;
  if(typed.length >= 4 && editsWithin(typed, word, typed.length >= 8 ? 2 : 1)) return .78;
  if(typed.length >= 5 && word.length > typed.length && editsWithin(typed, word.slice(0, typed.length), 1)) return .7;
  return 0;
}
function coverage(typed, words){
  if(!typed.length) return 0;
  return typed.reduce((sum, t) => sum + words.reduce((best, w) => Math.max(best, wordFit(t, w)), 0), 0) / typed.length;
}
const hitWords = h => plainWords([h.name, h.address, h.city, h.state, ABBR[h.state], h.postcode, h.country, h.kind].filter(Boolean).join(' '));
const PLACE_PULL = { city:22, town:17, state:18, country:18, county:8, village:11, suburb:8, neighbourhood:4, hamlet:5, island:10 };

/* "roseville mi": the state on the end says where, not what. Words that only repeat the hit's
   own state, ZIP or country come off the end before the name is judged. */
function nameOnly(typed, h){
  const region = new Set(plainWords([h.state, ABBR[h.state], h.postcode, h.country, h.cc === 'us' ? 'usa us' : ''].filter(Boolean).join(' ')));
  const out = typed.slice();
  while(out.length > 1 && region.has(out[out.length - 1])) out.pop();
  return out;
}

/* Lower is better. A wrong name costs far more than a long drive. */
function scoreHit(h, q, near){
  const typed = queryWords(q), name = plainWords(h.name), core = nameOnly(typed, h);
  const all = coverage(typed, hitWords(h));
  const inName = Math.max(coverage(typed, name), core.length < typed.length ? coverage(core, name) : 0);
  h.fit = all;
  let s = (1 - all) * 95 + (1 - inName) * 20;
  const flat = name.join(' '), bare = flat.split(' ').filter(w => !FILLER.has(w)).join(' ');
  const want = typed.join(' '), wantCore = core.join(' ');
  const exact = flat === want || bare === want || flat === wantCore || bare === wantCore;
  const starts = flat.startsWith(want) || flat.startsWith(wantCore);
  /* two places with the same name: only distance matters */
  s += Math.min(h.rank || 0, 12) * (exact && near && !near.rough && !PLACE_PULL[h.kind] ? .05 : .9);
  if(exact) s -= 14;
  else if(starts) s -= 6;
  /* past a day's drive, far is far: Paris, France shouldn't lose to Paris, Texas */
  if(near) s += Math.log10(1 + Math.min(800, haversine(near, h) / 1000)) * (near.rough ? 3 : 12);
  if(exact && PLACE_PULL[h.kind]) s -= PLACE_PULL[h.kind];
  /* weather is usually asked of a town: half-typed, the town still edges out its own library */
  else if(starts && PLACE_PULL[h.kind]) s -= PLACE_PULL[h.kind] * .35;
  const num = leadingNumber(q);
  if(num){
    if(h.housenumber === num) s -= 40;
    else if(h.housenumber) s += 25;
    if(h.source === 'census') s -= 6;
  }else if(h.isStreet && !typed.some(w => STREET_WORD.has(w))) s += 14;
  h.score = s;
  h.strong = exact || (all > .9 && inName > .9);
  return h;
}
export function rankHits(list, q, near){
  const scored = list.map(h => scoreHit({ ...h }, q, near)).sort((a, b) => a.score - b.score);
  const good = scored.some(h => h.fit > .85);
  const seen = [];
  return scored.filter(h => {
    if(h.fit < .3 && scored.length > 1) return false;
    if(good && h.fit < .5) return false;
    const key = plainWords(h.name).join(' ');
    const twin = seen.some(o => o.key === key && ((h.isStreet && o.isStreet && h.city === o.city) || haversine(o, h) < 250));
    if(twin) return false;
    seen.push({ key, lat: h.lat, lon: h.lon, isStreet: h.isStreet, city: h.city });
    return true;
  });
}

/* the grey line under the name, the way a local would write it */
export function hitContext(h){
  const st = ABBR[h.state] || h.state || '';
  const bits = [];
  if(h.address && h.address !== h.name) bits.push(h.address);
  if(h.city && h.city !== h.name) bits.push(h.city);
  const tail = h.housenumber && h.address === h.name ? [st, h.postcode].filter(Boolean).join(' ') : st;
  if(tail) bits.push(tail);
  if(h.country && (!biasCC || h.cc !== biasCC)) bits.push(SHORT_COUNTRY[h.country] || h.country);
  return bits.join(', ');
}
export function makeHit(o){
  const h = { rank: 0, housenumber: '', kind: 'place', cc: '', city: '', state: '', postcode: '', country: '', address: '', ...o };
  h.ctx = o.ctx ?? hitContext(h);
  return h;
}

/* ---------- the sources ---------- */
export async function fromPhoton(q, near, signal, { local = false, limit = 15 } = {}){
  let lean = '';
  if(near){
    lean = `&lat=${near.lat.toFixed(3)}&lon=${near.lon.toFixed(3)}&zoom=${near.rough ? 5 : 10}`;
    if(local && !near.rough){
      const d = .9;
      lean += `&bbox=${(near.lon - d).toFixed(2)},${(near.lat - d).toFixed(2)},${(near.lon + d).toFixed(2)},${(near.lat + d).toFixed(2)}`;
    }
  }
  const r = await fetch(`${PHOTON}/?q=${encodeURIComponent(q)}&limit=${limit}${lean}`, { signal });
  if(!r.ok) throw new Error('photon');
  const j = await r.json(), num = leadingNumber(q);
  return (j.features || []).map((f, i) => {
    const p = f.properties || {}, c = f.geometry?.coordinates || [];
    const address = [p.housenumber, p.street].filter(Boolean).join(' ');
    /* A real place keeps its real name, house number or not. The address only leads when an
       address is what they typed. */
    const typedAddress = num && p.housenumber === num;
    const name = (!typedAddress && p.name) || (p.housenumber ? address : '') || p.name || p.street || p.city || p.state || p.country || 'Unnamed';
    const isStreet = p.osm_key === 'highway' && p.osm_value !== 'trailhead' && p.osm_value !== 'bus_stop' || p.type === 'street';
    return makeHit({
      lat: c[1], lon: c[0], name, rank: i, source: 'photon', address, isStreet,
      housenumber: p.housenumber || '', kind: isStreet ? 'street' : prettyKind(p), osm: p.osm_value || '',
      isPlace: !!p.name && name === p.name && !isStreet,
      city: p.city || p.district || p.locality || p.county || '', state: p.state || '',
      postcode: p.postcode || '', country: p.country || '', cc: (p.countrycode || '').toLowerCase()
    });
  }).filter(x => isFinite(x.lat) && isFinite(x.lon));
}

/* OSM's U.S. house numbers are patchy; the Census has every street range. Free, keyless, and
   JSONP because CORS there is unreliable. */
function jsonp(url, ms = 5000){
  return new Promise((res, rej) => {
    const cb = '__lw' + Math.random().toString(36).slice(2);
    const s = document.createElement('script');
    const timer = setTimeout(() => { cleanup(); rej(new Error('timeout')); }, ms);
    function cleanup(){ clearTimeout(timer); delete window[cb]; s.remove(); }
    window[cb] = d => { cleanup(); res(d); };
    s.onerror = () => { cleanup(); rej(new Error('jsonp')); };
    s.src = url + (url.includes('?') ? '&' : '?') + 'callback=' + cb;
    document.head.appendChild(s);
  });
}
export function censusHits(j){
  return (j?.result?.addressMatches || []).slice(0, 4).map((m, i) => {
    /* matchedAddress is the address asked for. addressComponents.fromAddress is only where the
       block's number range begins: using it renames 23164 to 23028. */
    const parts = String(m.matchedAddress || '').split(',').map(x => x.trim());
    const line = titleCase(parts[0] || '');
    return makeHit({
      lat: +m.coordinates?.y, lon: +m.coordinates?.x, name: line, address: line, rank: i, source: 'census', kind: 'address',
      housenumber: (line.match(/^(\d+[A-Za-z]?)\b/) || [])[1] || '',
      city: titleCase(parts[1] || ''), state: parts[2] || '', postcode: parts[3] || '', country: 'United States', cc: 'us'
    });
  }).filter(x => isFinite(x.lat) && isFinite(x.lon));
}
export const CENSUS = 'https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?benchmark=Public_AR_Current';
export async function fromCensus(q){
  return censusHits(await jsonp(`${CENSUS}&format=jsonp&address=${encodeURIComponent(q)}`));
}
export function wantsCensus(q){
  const letters = q.replace(/^\s*\d{1,6}\s*/, '').replace(/[^A-Za-z]/g, '').length;
  return !!leadingNumber(q) && letters >= 4 && (biasCC === 'us' || STATE_TOKEN.test(q) || /\b\d{5}(?:-\d{4})?\b/.test(q));
}

/* Nominatim's rules forbid search-as-you-type, so it only ever runs when someone presses Enter
   on nothing or taps for more. */
export async function fromNominatim(q, near, signal){
  let box = '';
  if(near && !near.rough){
    const d = 1.6;
    box = `&viewbox=${(near.lon - d).toFixed(2)},${(near.lat + d).toFixed(2)},${(near.lon + d).toFixed(2)},${(near.lat - d).toFixed(2)}&bounded=0`;
  }
  const j = await queuedNominatimJson(`${NOM}/search?format=jsonv2&limit=12&addressdetails=1&accept-language=en${box}&q=${encodeURIComponent(q)}`, 6000);
  if(signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  return j.map((n, i) => {
    const a = n.address || {}, address = [a.house_number, a.road].filter(Boolean).join(' ');
    const isStreet = n.category === 'highway' && !['trailhead','bus_stop'].includes(n.type);
    const city = a.city || a.town || a.village || a.hamlet || a.suburb || a.county || '';
    const name = n.name || address || city || String(n.display_name || '').split(',')[0];
    return makeHit({
      lat: parseFloat(n.lat), lon: parseFloat(n.lon), name, rank: i, source: 'nominatim', address, isStreet,
      housenumber: a.house_number || '', osm: n.type || '', isPlace: !!n.name && !isStreet,
      kind: isStreet ? 'street' : (!n.name && a.house_number ? 'address' : String(['city','town','village'].includes(n.addresstype) ? n.addresstype : n.type || 'place').replace(/_/g, ' ')),
      city, state: a.state || '', postcode: a.postcode || '', country: a.country || '', cc: (a.country_code || '').toLowerCase()
    });
  }).filter(x => isFinite(x.lat) && isFinite(x.lon));
}

/* Raw OpenStreetMap: named places the geocoders missed. */
export async function fromOverpass(q, near, signal){
  if(!near || near.rough || leadingNumber(q)) return [];
  const raw = String(q || '').split(',')[0].trim();
  if(raw.length < 4 || raw.length > 70) return [];
  const safe = raw.replace(/[\\.^$|?*+()[\]{}]/g, '\\$&').replace(/"/g, '\\"');
  const at = `65000,${near.lat.toFixed(4)},${near.lon.toFixed(4)}`;
  const r = await fetch(OVERPASS, {
    method: 'POST', signal,
    headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
    body: 'data=' + encodeURIComponent(`[out:json][timeout:9];(nwr(around:${at})["name"~"${safe}",i];);out center tags 35;`)
  });
  if(!r.ok) throw new Error('overpass');
  return ((await r.json()).elements || []).map((e, i) => {
    const t = e.tags || {}, c = e.center || e;
    const osm = t.amenity || t.tourism || t.leisure || t.shop || t.natural || t.highway || t.place || 'place';
    const address = [t['addr:housenumber'], t['addr:street']].filter(Boolean).join(' ');
    return makeHit({
      lat: Number(c.lat), lon: Number(c.lon), name: t.name || t.brand || t.operator || '', rank: Math.min(i, 12), source: 'overpass', osm,
      kind: String(osm).replace(/_/g, ' '), address, housenumber: t['addr:housenumber'] || '', isPlace: true,
      city: t['addr:city'] || t['addr:town'] || t['addr:village'] || '', state: t['addr:state'] || '', cc: biasCC || ''
    });
  }).filter(x => isFinite(x.lat) && isFinite(x.lon) && x.name);
}

/* ---------- one search, start to finish ----------
   What the box runs after a pause in typing. `take` is the Census fetcher so a test (or a
   browser without JSONP) can swap it. Returns the raw pool plus whether Photon was down. */
export async function quickSearch(q, near, signal, census = fromCensus){
  let found = [], down = false;
  const take = list => { found = found.concat(list || []); };
  await Promise.allSettled([
    fromPhoton(q, near, signal).then(take, e => { if(e?.name !== 'AbortError') down = true; }),
    wantsCensus(q) ? Promise.race([census(q).then(take, () => {}), sleep(2600)]) : null
  ]);
  if(signal?.aborted) return { found, down };
  /* number typed but not on file: offer the street itself, and say so */
  const num = leadingNumber(q);
  if(num && !down && !found.some(h => h.housenumber === num)){
    const street = q.replace(/^\s*\d{1,6}\s*/, '').trim();
    if(street.length > 2){
      try{ take((await fromPhoton(street, near, signal, { local: true, limit: 5 })).filter(h => h.isStreet).map(h => ({ ...h, approx: true, rank: h.rank + 2 }))); }catch(e){}
    }
  }
  return { found, down };
}

/* A picked result as a forecast spot: the name on top, where it is underneath. A town gets its
   state spelled out, and a ZIP code reads better as its town. */
export function hitToPlace(h){
  const st = ABBR[h.state] || h.state || '', at = { lat: +h.lat, lon: +h.lon };
  if(h.osm === 'postcode' && h.city) return { ...at, name: h.city, admin: [st, h.name].filter(Boolean).join(' ') };
  if(PLACE_PULL[h.kind]){
    const abroad = h.country && (!biasCC || h.cc !== biasCC) ? SHORT_COUNTRY[h.country] || h.country : '';
    return { ...at, name: h.name, admin: [h.state !== h.name ? h.state : '', abroad !== h.name ? abroad : ''].filter(Boolean).join(', ') };
  }
  return { ...at, name: h.name, admin: h.ctx || '' };
}
