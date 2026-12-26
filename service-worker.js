/* LEMONS. service worker.
   Old version served app.js/style.css cache-first while fetching index.html fresh, so a deploy
   could run new HTML against old JS until someone remembered to bump the cache name.
   Now: our own files are network-first (revalidated with the server, so they're always one
   matching set when online) and fall back to the cache only when offline. Versioned vendor
   files never change, so they're served cache-first. Weather APIs are never cached here. */
const CACHE = 'lemons-shell';
const SHELL = [
  './', './index.html', './css/lemons.css', './manifest.webmanifest',
  './js/main.js', './js/util.js', './js/state.js',
  './js/wx/codes.js', './js/wx/sources.js', './js/wx/sourceinfo.js', './js/wx/blend.js', './js/wx/air.js', './js/wx/load.js',
  './js/ui/app.js', './js/ui/sheet.js', './js/ui/back.js', './js/ui/places.js', './js/ui/searchbox.js', './js/ui/geosearch.js', './js/ui/sourcesheet.js', './js/ui/pager.js', './js/ui/format.js', './js/ui/icons.js',
  './js/ui/says.js', './js/ui/sky.js', './js/ui/current.js', './js/ui/hourly.js', './js/ui/daily.js', './js/ui/detail.js',
  './js/ui/history.js', './js/ui/radar.js', './js/ui/airview.js',
  './js/lemon/lemon.js', './js/lemon/weather.js', './js/lemon/intro.js', './js/lemon/squeeze.js',
  './js/eggs/doors.js', './js/eggs/shared.js',
  './vendor/leaflet-1.9.4/leaflet.js', './vendor/leaflet-1.9.4/leaflet.css',
  './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for(const k of await caches.keys()) if(k !== CACHE) await caches.delete(k);   // drops the old lemons-weather-vNN caches
    await self.registration.navigationPreload?.enable().catch(() => {});
    await self.clients.claim();
  })());
});

const isVendor = url => url.pathname.includes('/vendor/');
self.addEventListener('fetch', e => {
  const req = e.request;
  if(req.method !== 'GET') return;
  const url = new URL(req.url);
  if(url.origin !== self.location.origin) return;     // weather, radar, maps, fonts: always live

  if(isVendor(url)){
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => { if(res.ok){ const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); } return res; })));
    return;
  }
  e.respondWith((async () => {
    try{
      const res = (req.mode === 'navigate' && await e.preloadResponse) || await fetch(req, { cache: 'no-cache' });
      if(res.ok){ const copy = res.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(req.mode === 'navigate' ? './index.html' : req, copy))); }
      return res;
    }catch(err){
      const hit = await caches.match(req.mode === 'navigate' ? './index.html' : req, { ignoreSearch: req.mode === 'navigate' });
      if(hit) return hit;
      throw err;
    }
  })());
});
