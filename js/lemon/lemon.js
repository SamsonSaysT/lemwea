/* Lemon controller: one WebGL stage, moved between slots (loading → hero, location screen),
   plus the intro cut. three.js loads lazily; anything that can't run it gets the flat lemon. */
import { deviceHints, reducedMotion, clamp } from '../util.js';
import { lemonFruit } from '../ui/icons.js';

const TAU = Math.PI * 2;
let stage = null, loading = null, failed = false;
let host = null, mode = 'hero', weather = null, introActive = false, pendingHost = null;
let raf = 0, last = 0, lastRender = 0, time = 0, visible = true, io = null, ro = null;
const anim = { yaw: -.55, yawVel: .2, dragging: false, s: 0, sv: 0, flashT: -1, nextFlash: 4, bob: 0, shadowFade: 1 };
const cur = { wet: 0, frost: 0, snow: 0, fog: 0, keyI: 2.9, env: .6, rim: 1.1, shadow: .22, rain: 0, snowfall: 0 };

export function supported(){
  if(failed || deviceHints.saveData) return false;
  try{ const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); }catch(e){ return false; }
}

export function ready(){
  if(stage) return Promise.resolve(stage);
  if(loading) return loading;
  if(!supported()) return Promise.resolve(null);
  loading = import('./core.js').then(async m => {
    stage = m.createStage();
    stage.canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); failed = true; fallbackAll(); }, false);
    applyTheme();
    applyWeather(true);
    await stage.warm();
    return stage;
  }).catch(err => { console.warn('lemon 3D unavailable:', err); failed = true; stage = null; return null; });
  return loading;
}

/* ---------- theme ---------- */
const cssVar = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
function applyTheme(){
  if(!stage) return;
  const dark = document.documentElement.dataset.theme === 'dark';
  stage.U.uFogColor.value.set(cssVar('--pith') || (dark ? '#15150F' : '#FFFDF4'));
  stage.precipMat.color.set(dark ? 0xdfe6ee : 0x7d8fa3);
  stage.snowColor = dark ? 0xf4f7fb : 0xc3cfda; stage.rainColor = dark ? 0xdfe6ee : 0x7d8fa3;
  stage.shadowMat.color.set(dark ? 0x000000 : 0x2a2410);
  kick();
}
window.addEventListener('lemons:theme', applyTheme);

/* ---------- slots ---------- */
function flatInto(el){
  if(!el || el.querySelector('.lemonflat')) return;
  const d = document.createElement('div');
  d.className = 'lemonflat';
  d.innerHTML = lemonFruit(96);
  el.appendChild(d);
}
function fallbackAll(){ document.querySelectorAll('[data-lemon]').forEach(el => { el.classList.add('flat'); flatInto(el); }); stage?.canvas.remove(); }

export function attach(el, opts = {}){
  if(!el) return;
  mode = opts.mode || 'hero';
  if(opts.weather) weather = opts.weather;
  el.dataset.lemon = mode;
  if(!supported() || reducedMotion() && mode === 'loading'){ el.classList.add('flat'); flatInto(el); if(stage) applyWeather(true); return; }
  flatInto(el);                         // instant placeholder; the canvas fades in over it
  el.classList.add('pending');
  ready().then(s => {
    if(!s){ el.classList.add('flat'); return; }
    if(!el.isConnected) return;
    if(introActive){ pendingHost = el; return; }
    mount(el);
  });
}
function mount(el){
  host = el;
  el.classList.remove('pending');
  el.prepend(stage.canvas);
  requestAnimationFrame(() => el.classList.add('live'));
  wireGrab(el);
  io?.disconnect();
  io = new IntersectionObserver(es => { visible = es.some(e => e.isIntersecting); kick(); }, { threshold: 0 });
  io.observe(el);
  ro?.disconnect();
  ro = new ResizeObserver(() => { resize(); kick(); });
  ro.observe(el);
  resize();
  applyWeather(true);
  resetPose();
  kick();
}
export function setWeather(w){ weather = w; if(stage) applyWeather(false); kick(); }

/* ---------- sizing / camera ---------- */
function resize(){
  if(!stage || !host) return;
  const w = Math.max(1, host.clientWidth), h = Math.max(1, host.clientHeight);
  const dpr = Math.min(window.devicePixelRatio || 1, introActive ? 1.75 : 2);
  stage.renderer.setPixelRatio(dpr);
  stage.renderer.setSize(w, h, false);
  stage.canvas.style.width = '100%'; stage.canvas.style.height = '100%';
  fit(w, h);
}
function fit(w, h){
  const cam = stage.camera, aspect = w / h, tan = Math.tan(cam.fov * Math.PI / 360);
  cam.aspect = aspect;
  let d;
  if(introActive){
    const lemonPx = Math.min(w * .6, 360, h * .55);
    d = (2.75 * w / lemonPx) / (2 * tan * aspect);
  }else{
    const frac = mode === 'loading' ? .5 : .62;
    d = Math.max((2.05 / frac) / (2 * tan), (2.75 / .86) / (2 * tan * aspect));
  }
  const pitch = introActive ? .02 : .14;
  cam.position.set(0, Math.sin(pitch) * d, Math.cos(pitch) * d);
  cam.lookAt(0, introActive ? 0 : -.08, 0);
  cam.updateProjectionMatrix();
  stage.viewHalfW = d * tan * aspect;   // world half-width at the lemon
  stage.viewHalfH = d * tan;
}

/* ---------- weather → materials & lights ---------- */
function applyWeather(snap){
  if(!stage) return;
  const w = weather || {};
  const L = stage.key;
  if(w.light){
    L.position.set(w.light.dir[0] * 5, w.light.dir[1] * 5, w.light.dir[2] * 5);
    L.color.setHex(w.light.color);
    stage.hemi.color.setHex(w.hemi.sky); stage.hemi.groundColor.setHex(w.hemi.ground); stage.hemi.intensity = w.hemi.intensity;
    if(w.rimColor != null) stage.rim.color.setHex(w.rimColor);
  }
  const tgt = { wet: w.wet || 0, frost: w.frost || 0, snow: w.snow || 0, fog: w.fog || 0, keyI: w.light?.intensity ?? 2.9,
    env: w.env ?? .6, rim: w.rimIntensity ?? 1.1, shadow: w.shadow ?? .22, rain: w.rain || 0, snowfall: w.snowfall || 0 };
  if(snap) Object.assign(cur, tgt);
  cur.target = tgt;
  stage.rain.visible = tgt.rain > 0; stage.snow.visible = tgt.snowfall > 0;
  if(snap) syncUniforms();
}
function syncUniforms(){
  const U = stage.U;
  U.uWet.value = cur.wet; U.uFrost.value = cur.frost; U.uSnow.value = cur.snow; U.uFog.value = cur.fog;
  stage.key.intensity = cur.keyI; stage.scene.environmentIntensity = cur.env; stage.rim.intensity = cur.rim;
}

/* ---------- interaction: drag to spin, tap to squeeze ---------- */
function wireGrab(el){
  const grab = el.querySelector('.lemongrab');
  if(!grab || grab.dataset.wired) return;
  grab.dataset.wired = '1';
  let lastX = 0, t0 = 0, lastT = 0, moved = 0, id = null;
  grab.addEventListener('pointerdown', e => {
    id = e.pointerId; grab.setPointerCapture(id);
    lastX = e.clientX; t0 = lastT = performance.now(); moved = 0; anim.dragging = true; kick();
  });
  grab.addEventListener('pointermove', e => {
    if(e.pointerId !== id) return;
    const now = performance.now(), dx = e.clientX - lastX;
    moved += Math.abs(dx);
    anim.yaw += dx * .012;
    anim.yawVel = anim.yawVel * .4 + (dx * .012 / Math.max(8, now - lastT) * 1000) * .6;
    lastX = e.clientX; lastT = now; kick();
  });
  const end = e => {
    if(e.pointerId !== id) return;
    id = null; anim.dragging = false;
    if(moved < 6 && performance.now() - t0 < 350) squeeze();
    anim.yawVel = clamp(anim.yawVel, -14, 14);
    kick();
  };
  grab.addEventListener('pointerup', end);
  grab.addEventListener('pointercancel', end);
  grab.addEventListener('keydown', e => { if(e.key === 'Enter' || e.key === ' '){ e.preventDefault(); squeeze(); } });
}
export function squeeze(power = 1){ anim.sv += 2.6 * power; kick(); }
function resetPose(){ anim.yaw = -.55; anim.yawVel = .2; anim.s = 0; anim.sv = 0; }

/* ---------- loop ---------- */
export function kick(){ if(!raf && stage && (host || introActive)) { last = performance.now(); raf = requestAnimationFrame(loop); } }
function running(){ return stage && !document.hidden && (introActive || (host && host.isConnected && visible)); }
document.addEventListener('visibilitychange', kick);

function loop(now){
  raf = 0;
  if(!running()) return;
  const dt = Math.min(.05, (now - last) / 1000); last = now; time += dt;
  const hot = introActive || anim.dragging || Math.abs(anim.s) > .002 || Math.abs(anim.sv) > .01 || mode === 'loading' || anim.flashT >= 0;
  update(dt);
  if(hot || now - lastRender > 32){ stage.renderer.render(stage.scene, stage.camera); lastRender = now; }
  if(reducedMotion() && !introActive && !anim.dragging && !hot) return;   // one still frame is enough
  raf = requestAnimationFrame(loop);
}

function update(dt){
  const s = stage, w = weather || {};
  s.U.uTime.value = time;
  if(introActive) return updateIntro(dt);
  /* ease weather changes in */
  if(cur.target){ const k = Math.min(1, dt * 2.5); for(const key in cur.target) cur[key] += (cur.target[key] - cur[key]) * k; syncUniforms(); }

  /* spin: idle drift, drag, inertia back to the drift */
  const idle = mode === 'loading' ? 1.25 : .2 + (w.wind || 0) * .12;
  if(!anim.dragging){ anim.yawVel += (idle - anim.yawVel) * Math.min(1, dt * 1.6); anim.yaw += anim.yawVel * dt; }
  s.spin.rotation.y = anim.yaw;
  /* squash spring (+ the loading squeeze) */
  if(mode === 'loading'){ const ph = (time * 1.6) % 1; anim.sv += (ph < .18 ? 9 : 0) * dt; }
  anim.sv += (-170 * anim.s - 11 * anim.sv) * dt; anim.s += anim.sv * dt;
  const sq = clamp(anim.s, -.25, .3);
  s.tilt.scale.set(1 + sq * .55, 1 - sq, 1 + sq * .55);
  /* sway with the wind, breathe a little */
  const wind = w.wind || 0;
  s.tilt.rotation.z = .1 + Math.sin(time * 1.25) * (.012 + .05 * wind);
  s.tilt.rotation.x = Math.sin(time * .85 + 1) * (.01 + .03 * wind);
  s.root.position.y = Math.sin(time * 1.1) * .035 - sq * .5;
  /* contact shadow follows the light and the bob */
  const st = w.shadowStretch || 1;
  s.shadow.position.set(-(w.lightX || 0) * .35, -1.03, -.05);
  s.shadow.scale.set(2.5 * st * (1 + sq * .4), 1.45, 1);
  s.shadowMat.opacity = cur.shadow * (1 - Math.max(0, s.root.position.y) * 1.2);
  /* lightning: a double flicker every so often */
  if(w.storm){
    anim.nextFlash -= dt;
    if(anim.nextFlash <= 0 && anim.flashT < 0){ anim.flashT = 0; anim.nextFlash = 5 + Math.random() * 8; }
  }
  if(anim.flashT >= 0){
    anim.flashT += dt; const f = anim.flashT;
    s.flash.intensity = f < .07 ? 7 : f < .14 ? 0 : f < .24 ? 4 : 0;
    if(f > .3){ anim.flashT = -1; s.flash.intensity = 0; }
  }
  updatePrecip(dt, wind);
}

function updatePrecip(dt, wind){
  const s = stage, halfW = (s.viewHalfW || 4) + .5, top = (s.viewHalfH || 2.5) + .6;
  if(s.rain.visible){
    const n = Math.round(s.PN * cur.rain);
    s.rain.count = n;
    for(let i = 0; i < n; i++){
      const d = s.drops[i];
      d.y -= (7 + d.s * 3) * dt; d.x += (-1 - wind * 3) * dt * .6;
      if(d.y < -1.6){ d.y = top + Math.random() * 1.5; d.x = (Math.random() - .5) * halfW * 2 + wind * 1.5; }
      if(d.x < -halfW) d.x += halfW * 2;
      s.tmp.position.set(d.x, d.y, d.z); s.tmp.rotation.set(0, 0, .18 + wind * .35); s.tmp.scale.setScalar(d.s);
      s.tmp.updateMatrix(); s.rain.setMatrixAt(i, s.tmp.matrix);
    }
    s.rain.instanceMatrix.needsUpdate = true;
    s.precipMat.opacity = .32; if(s.rainColor != null) s.precipMat.color.setHex(s.rainColor);
  }
  if(s.snow.visible){
    const n = Math.round(s.PN * cur.snowfall);
    s.snow.count = n;
    for(let i = 0; i < n; i++){
      const d = s.drops[i];
      d.y -= (.55 + d.s * .35) * dt; d.x += (Math.sin(time * .9 + d.ph) * .25 - wind * .8) * dt;
      if(d.y < -1.4){ d.y = top + Math.random(); d.x = (Math.random() - .5) * halfW * 2; }
      if(d.x < -halfW) d.x += halfW * 2;
      s.tmp.position.set(d.x, d.y, d.z); s.tmp.rotation.set(0, 0, 0); s.tmp.scale.setScalar(d.s);
      s.tmp.updateMatrix(); s.snow.setMatrixAt(i, s.tmp.matrix);
    }
    s.snow.instanceMatrix.needsUpdate = true;
    s.precipMat.opacity = .85; if(s.snowColor != null) s.precipMat.color.setHex(s.snowColor);
  }
}

/* ---------- intro: drop, knife, split ---------- */
let intro = null;
const easeOut3 = t => 1 - (1 - t) ** 3, easeInOut3 = t => t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;

export async function playIntro(overlay, { deadline = 650 } = {}){
  const s = await Promise.race([ready(), new Promise(r => setTimeout(() => r(null), deadline))]);
  if(!s || !overlay.isConnected) return false;
  introActive = true;
  document.documentElement.classList.add('intro3d');
  const stageEl = overlay.querySelector('.introcanvas');
  host = stageEl; stageEl.prepend(s.canvas);
  overlay.classList.add('is3d');
  s.whole.visible = true; s.halfR.visible = s.halfL.visible = false;
  s.halfR.position.set(0, 0, 0); s.halfL.position.set(0, 0, 0); s.halfR.rotation.set(0, 0, 0); s.halfL.rotation.set(0, 0, 0);
  s.rain.visible = s.snow.visible = false;
  s.U.uWet.value = s.U.uFrost.value = s.U.uSnow.value = s.U.uFog.value = 0;
  s.key.position.set(-3.5, 6, 4.5); s.key.color.setHex(0xfff4e0); s.key.intensity = 2.9; s.scene.environmentIntensity = .62; s.rim.intensity = 1.1; s.rim.color.setHex(0xffe7a8);
  s.hemi.color.setHex(0xfff7e0); s.hemi.groundColor.setHex(0xd8cfa8); s.hemi.intensity = .35;
  resize();
  const line = overlay.querySelector('.cutline');
  const lemonPxH = 2.1 / (2 * s.viewHalfH) * stageEl.clientHeight;
  if(line) line.style.height = `${Math.round(lemonPxH * 1.3)}px`;
  anim.s = 0; anim.sv = 0;
  return new Promise(resolve => {
    intro = { t: 0, overlay, line, resolve, droplets: null, split: false, done: false };
    kick();
  });
}
export function skipIntro(){ if(intro && !intro.done) intro.t = Math.max(intro.t, 1.75); }

function updateIntro(dt){
  const s = stage, I = intro; if(!I) return;
  I.t += dt;
  const t = I.t;
  /* 0–.52s: the drop (gravity), with a squash on landing */
  if(t < .52){
    const p = t / .52;
    s.root.position.y = 3.4 * (1 - p) * (1 - p);
    s.spin.rotation.y = -1.3 * (1 - easeOut3(p));
    s.tilt.rotation.set(0, 0, .25 * (1 - p));
  }else{
    if(!I.landed){ I.landed = true; anim.sv -= 3.2; s.root.position.y = 0; s.spin.rotation.y = 0; s.tilt.rotation.set(0, 0, 0); }
  }
  anim.sv += (-190 * anim.s - 12 * anim.sv) * dt; anim.s += anim.sv * dt;
  const sq = clamp(anim.s, -.25, .3);
  s.tilt.scale.set(1 - sq * .55, 1 + sq, 1 - sq * .55);
  /* .6s: the knife */
  if(t > .6 && !I.cut){ I.cut = true; I.overlay.classList.add('cut'); }
  /* .86s: swap to halves and part them */
  if(t > .86 && !I.split){
    I.split = true; s.whole.visible = false; s.halfR.visible = s.halfL.visible = true;
    I.overlay.classList.add('open');
    I.droplets = spawnDroplets();
  }
  if(I.split){
    const p = easeInOut3(clamp((t - .86) / .9, 0, 1));
    const out = (s.viewHalfW || 2.4) + 1.7;
    s.halfR.position.set(p * out, -p * .35, p * .6); s.halfR.rotation.set(0, p * 1.15, -p * .15);
    s.halfL.position.set(-p * out, -p * .35, p * .6); s.halfL.rotation.set(0, -p * 1.15, p * .15);
    tickDroplets(dt);
  }
  s.shadow.position.set(0, -1.03 + (s.root.position.y > 0 ? 0 : 0), -.05);
  s.shadow.scale.set(2.6 * (1 - Math.min(1, s.root.position.y / 3.4) * .6), 1.45, 1);
  s.shadowMat.opacity = .2 * (1 - Math.min(1, s.root.position.y / 2.4)) * (I.split ? Math.max(0, 1 - (t - .86) * 2.2) : 1);
  if(t > 1.78 && !I.done){ I.done = true; endIntro(); }
}
function spawnDroplets(){
  const T = stage.T;
  const geo = new T.SphereGeometry(.05, 12, 8);
  const mat = new T.MeshPhysicalMaterial({ color: 0xf6d24a, roughness: .05, clearcoat: 1, transparent: true, opacity: .9 });
  const n = 16, mesh = new T.InstancedMesh(geo, mat, n);
  mesh.frustumCulled = false;
  const ps = Array.from({ length: n }, () => {
    const a = Math.random() * TAU, r = Math.random() * .8;
    return { x: 0, y: Math.sin(a) * r, z: Math.cos(a) * r * .6 + .3, vx: (Math.random() - .5) * 3.4, vy: 1.6 + Math.random() * 2.6, vz: 1 + Math.random() * 1.5, s: .5 + Math.random() * .9 };
  });
  stage.scene.add(mesh);
  return { mesh, ps, geo, mat, age: 0 };
}
function tickDroplets(dt){
  const D = intro?.droplets; if(!D) return;
  D.age += dt;
  const k = Math.max(0, 1 - D.age / .75);
  D.ps.forEach((p, i) => {
    p.vy -= 9.5 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    stage.tmp.position.set(p.x, p.y, p.z); stage.tmp.rotation.set(0, 0, 0);
    stage.tmp.scale.set(p.s * k, p.s * k * 1.25, p.s * k); stage.tmp.updateMatrix(); D.mesh.setMatrixAt(i, stage.tmp.matrix);
  });
  D.mesh.instanceMatrix.needsUpdate = true;
}
function endIntro(){
  const I = intro;
  I.overlay.classList.add('done');
  setTimeout(() => {
    const D = I.droplets;
    if(D){ stage.scene.remove(D.mesh); D.geo.dispose(); D.mat.dispose(); }
    stage.whole.visible = true; stage.halfR.visible = stage.halfL.visible = false;
    stage.root.position.set(0, 0, 0); stage.tilt.rotation.set(0, 0, 0); stage.tilt.scale.set(1, 1, 1);
    introActive = false; intro = null;
    document.documentElement.classList.remove('intro3d');
    host = null;
    stage.canvas.remove();
    I.resolve(true);
    const next = pendingHost || document.querySelector('[data-lemon].pending');
    pendingHost = null;
    if(next && next.isConnected) mount(next);
  }, 260);
}
