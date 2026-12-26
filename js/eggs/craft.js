import { $, esc, store } from '../util.js';
import { state } from '../state.js';
import { moonPhase, moonShadowPath, solarTimes } from '../ui/sky.js';
import { lemonSpinner } from '../ui/icons.js';
import { closeSky } from './shared.js';
import { backOpen, backClosed } from '../ui/back.js';

/* =====================================================================
   SECRET DOOR #4: LEMONCRAFT. (click the Lemonset time)
   A tiny creative-mode voxel sandbox. Superflat grove, six lemon blocks,
   fly around, build whatever. Desktop + touch.
   ===================================================================== */
const LC = { open:false, three:null, raf:0, blocks:new Map(), sel:0, cap:6000,
  yaw:0, pitch:-0.15, keys:{}, joy:null, look:null, vy:0, saveT:null };
const LC_BLOCKS = [
  {name:'Zest',  color:0xF4CE3E}, {name:'Rind',  color:0xDDB32A},
  {name:'Flesh', color:0xFBF0B2}, {name:'Pith',  color:0xFFFDF4},
  {name:'Leaf',  color:0x4E7A3A}, {name:'Ink',   color:0x23241B}
];
const loadThree = () => import('../../vendor/three-0.187.0.min.js');
export function openLemoncraft(){
  if(LC.open) return;
  closeSky();
  LC.open = true;
  backOpen(closeLemoncraft);
  const touch = 'ontouchstart' in window;
  const el = document.createElement('div');
  el.id = 'lcmodal';
  el.innerHTML = `
    <div class="lcload">${lemonSpinner()}<h2>Planting the grove\u2026</h2></div>
    <div class="lctop">
      <span class="mstitle">LEMONCRAFT<span class="dot">.</span></span>
      <span class="lccount" id="lccount"></span>
      <span style="flex:1"></span>
      <button class="linkish" id="lcreset">clear grove</button>
      <button class="modalclose lcclose" id="lcclose" aria-label="Close">&times;</button>
    </div>
    <div class="lccross" id="lccross"></div>
    <div class="lchotbar" id="lchotbar">
      ${LC_BLOCKS.map((b,i)=>`<button class="lcswatch${i===0?' sel':''}" data-b="${i}" style="--c:#${b.color.toString(16).padStart(6,'0')}" aria-label="${esc(b.name)}"><i></i></button>`).join('')}
    </div>
    <p class="lchint">${touch
      ? 'left thumb to move \u00b7 drag to look \u00b7 tap to place \u00b7 hold to break \u00b7 buttons to fly'
      : 'click to lock in \u00b7 WASD + Space/Shift to fly \u00b7 right-click place \u00b7 left-click break \u00b7 1\u20136 blocks'}</p>
    ${touch?`<div class="lcfly"><button id="lcup" aria-label="Fly up">&#9650;</button><button id="lcdown" aria-label="Fly down">&#9660;</button></div>
    <div class="lcjoy" id="lcjoy"><i id="lcjoynub"></i></div>`:''}`;
  document.body.appendChild(el);
  document.body.style.overflow = 'hidden';
  $('#lcclose').addEventListener('click', closeLemoncraft);
  loadThree().then(T=>{ if(LC.open) lcStart(el, touch, T); }).catch(()=>{
    el.querySelector('.lcload h2').textContent = 'The grove failed to load \u2014 check the connection.';
  });
}
function lcMakeGrassTexture(){
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#A9BF7D'; ctx.fillRect(0,0,256,256);
  /* two-tone blade strokes, seeded so it tiles without visible repetition at this scale */
  let seed = 42;
  const rnd = () => { seed = (seed*1664525+1013904223)>>>0; return seed/4294967296; };
  const blade = (x,y,h,tone)=>{
    ctx.strokeStyle = tone; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
    const lean = (rnd()-0.5)*10;
    ctx.beginPath(); ctx.moveTo(x,y);
    ctx.quadraticCurveTo(x+lean*0.5, y-h*0.6, x+lean, y-h);
    ctx.stroke();
  };
  for(let i=0;i<420;i++){
    const x = rnd()*256, y = rnd()*256, h = 8+rnd()*13;
    blade(x,y,h, i%3===0 ? '#8FA968' : (i%3===1 ? '#B7CC8E' : '#9FB575'));
  }
  return c;
}
function lcMakeSunCanvas(){
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const ctx = c.getContext('2d'), cx=64, cy=64;
  ctx.strokeStyle = '#DDB32A'; ctx.lineWidth = 6; ctx.lineCap = 'round';
  for(let i=0;i<8;i++){
    const a = i*Math.PI/4 + Math.PI/8;
    ctx.beginPath();
    ctx.moveTo(cx+Math.cos(a)*39, cy+Math.sin(a)*39);
    ctx.lineTo(cx+Math.cos(a)*53, cy+Math.sin(a)*53);
    ctx.stroke();
  }
  ctx.beginPath(); ctx.arc(cx,cy,33,0,Math.PI*2); ctx.fillStyle='#F4CE3E'; ctx.fill();
  ctx.lineWidth=5; ctx.strokeStyle='#23241B'; ctx.stroke();
  ctx.beginPath(); ctx.arc(cx,cy,23,0,Math.PI*2); ctx.fillStyle='#FFFDF4'; ctx.fill();
  ctx.strokeStyle='#F4CE3E'; ctx.lineWidth=5; ctx.lineCap='round';
  ctx.beginPath();
  ctx.moveTo(cx,cy-19); ctx.lineTo(cx,cy+19);
  ctx.moveTo(cx-19,cy); ctx.lineTo(cx+19,cy);
  ctx.moveTo(cx-13,cy-13); ctx.lineTo(cx+13,cy+13);
  ctx.moveTo(cx+13,cy-13); ctx.lineTo(cx-13,cy+13);
  ctx.stroke();
  return c;
}
function lcMakeMoonCanvas(frac, waxing){
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const ctx = c.getContext('2d'), cx=64, cy=64, r=33;
  ctx.beginPath(); ctx.arc(cx,cy,r,0,Math.PI*2); ctx.fillStyle='#F4CE3E'; ctx.fill();
  ctx.fillStyle = '#DDB32A';
  const seed = (x,y,rx,ry,rot)=>{ ctx.save(); ctx.translate(x,y); ctx.rotate(rot);
    ctx.beginPath(); ctx.ellipse(0,0,rx,ry,0,0,Math.PI*2); ctx.fill(); ctx.restore(); };
  seed(cx-15,cy-9,4,7,-0.5); seed(cx+13,cy+11,4,7,0.6); seed(cx-3,cy+15,3.5,6,-0.15);
  if(frac < 0.99){
    const d = moonShadowPath(cx, cy, r, frac);
    if(d){
      ctx.save();
      if(!waxing){ ctx.translate(cx*2, 0); ctx.scale(-1,1); }
      ctx.fillStyle = 'rgba(35,36,27,.85)';
      ctx.fill(new Path2D(d));
      ctx.restore();
    }
  }
  ctx.lineWidth=5; ctx.strokeStyle='#23241B';
  ctx.beginPath(); ctx.arc(cx,cy,r,0,Math.PI*2); ctx.stroke();
  return c;
}
function lcKey(x,y,z){ return x+'|'+y+'|'+z; }
function lcStart(el, touch, T){
  const load = el.querySelector('.lcload'); if(load) load.remove();
  const renderer = new T.WebGLRenderer({antialias:true});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.domElement.id = 'lccanvas';
  el.prepend(renderer.domElement);

  const srgb = t => { t.colorSpace = T.SRGBColorSpace; return t; };
  renderer.outputColorSpace = T.SRGBColorSpace;
  const scene = new T.Scene();
  scene.background = new T.Color(0xFFFDF4);
  scene.fog = new T.Fog(0xFFFDF4, 34, 110);

  scene.add(new T.HemisphereLight(0xFFFDF4, 0xC9C39A, 0.95*Math.PI));
  const dir = new T.DirectionalLight(0xFFF3BE, 0.55*Math.PI);
  dir.position.set(1.2, 1.8, 0.8); scene.add(dir);

  /* lemongrass ground — a tileable hand-drawn texture instead of a technical grid,
     so the grove floor actually looks like grass rather than graph paper */
  const grassTex = new T.CanvasTexture(lcMakeGrassTexture()); grassTex.colorSpace = T.SRGBColorSpace;
  grassTex.wrapS = grassTex.wrapT = T.RepeatWrapping;
  grassTex.repeat.set(26, 26);
  grassTex.anisotropy = 4;
  const ground = new T.Mesh(new T.PlaneGeometry(100,100), new T.MeshLambertMaterial({map:grassTex}));
  ground.rotation.x = -Math.PI/2; scene.add(ground);

  /* the sky: a lemon-sun and a lemon-moon, positioned along an arc using this
     location's actual sunrise/sunset — not decorative placeholders */
  const skyRise = (state.sun?.sunrise ? state.sun.sunrise : solarTimes(state.loc.lat, state.loc.lon)?.sunrise) || new Date(Date.now()-6*3600000);
  const skySet  = (state.sun?.sunset  ? state.sun.sunset  : solarTimes(state.loc.lat, state.loc.lon)?.sunset)  || new Date(Date.now()+6*3600000);
  const moon = moonPhase();
  const sunMat = new T.SpriteMaterial({map:srgb(new T.CanvasTexture(lcMakeSunCanvas())), transparent:true});
  const moonMat = new T.SpriteMaterial({map:srgb(new T.CanvasTexture(lcMakeMoonCanvas(moon.frac, moon.waxing))), transparent:true});
  const sunSprite = new T.Sprite(sunMat); sunSprite.scale.set(24,24,1); scene.add(sunSprite);
  const moonSprite = new T.Sprite(moonMat); moonSprite.scale.set(7,7,1); scene.add(moonSprite);
  const SKY_R = 74, SKY_Y0 = 6;
  function placeSky(sprite, angle){
    sprite.position.set(Math.cos(angle)*SKY_R, SKY_Y0 + Math.sin(angle)*SKY_R, -Math.sin(angle*0.4)*20 - 30);
  }
  function updateSky(){
    const now = Date.now(), dayLen = skySet - skyRise;
    const sunPhase = (now - skyRise.getTime()) / dayLen;
    const sunAngle = Math.PI * (1 - sunPhase);
    placeSky(sunSprite, sunAngle);
    placeSky(moonSprite, sunAngle + Math.PI);
  }
  updateSky();

  const camera = new T.PerspectiveCamera(72, window.innerWidth/window.innerHeight, 0.1, 240);
  const pos = new T.Vector3(0, 3.4, 9);
  LC.yaw = 0; LC.pitch = -0.12;

  const geo = new T.BoxGeometry(1,1,1);
  const edgeGeo = new T.EdgesGeometry(geo);
  const mats = LC_BLOCKS.map(b=>new T.MeshLambertMaterial({color:b.color}));
  const edgeDark = new T.LineBasicMaterial({color:0x23241B, transparent:true, opacity:0.32});
  const edgeLight = new T.LineBasicMaterial({color:0xFFFDF4, transparent:true, opacity:0.35});
  const blockGroup = new T.Group(); scene.add(blockGroup);

  function addBlock(x,y,z,type,skipSave){
    const k = lcKey(x,y,z);
    if(LC.blocks.has(k) || LC.blocks.size>=LC.cap) return;
    if(Math.abs(x)>48 || Math.abs(z)>48 || y<0 || y>30) return;
    const m = new T.Mesh(geo, mats[type]);
    m.position.set(x+0.5, y+0.5, z+0.5);
    m.userData = {x,y,z,type};
    m.add(new T.LineSegments(edgeGeo, type===5?edgeLight:edgeDark));
    blockGroup.add(m);
    LC.blocks.set(k, m);
    lcCount(); if(!skipSave) lcSave();
  }
  function removeBlock(m){
    const {x,y,z} = m.userData;
    blockGroup.remove(m);
    LC.blocks.delete(lcKey(x,y,z));
    lcCount(); lcSave();
  }
  function lcCount(){ const c=$('#lccount'); if(c) c.textContent = LC.blocks.size ? LC.blocks.size+' blocks' : ''; }
  function lcSave(){
    clearTimeout(LC.saveT);
    LC.saveT = setTimeout(()=>{
      store.set('lemons.craft', [...LC.blocks.values()].map(m=>[m.userData.x,m.userData.y,m.userData.z,m.userData.type]));
    }, 700);
  }
  (store.get('lemons.craft')||[]).forEach(([x,y,z,t])=>{ if(typeof t==='number' && mats[t]) addBlock(x,y,z,t,true); });
  lcCount();

  /* a little welcome tree if the grove is empty */
  if(!LC.blocks.size && !store.get('lemons.craft')){
    [[0,0],[0,1],[0,2]].forEach(([,y])=>addBlock(0,y,0,1,true));
    [[-1,3,0],[1,3,0],[0,3,-1],[0,3,1],[0,3,0],[0,4,0]].forEach(([x,y,z])=>addBlock(x,y,z,4,true));
    addBlock(1,4,0,0,true); addBlock(-1,4,-1,0,true);
  }

  const ray = new T.Raycaster(); ray.far = 11;
  function castFrom(nx, ny){
    ray.setFromCamera({x:nx, y:ny}, camera);
    const hitB = ray.intersectObjects(blockGroup.children, false)[0];
    const hitG = ray.intersectObject(ground, false)[0];
    if(hitB && (!hitG || hitB.distance <= hitG.distance)) return {type:'block', hit:hitB};
    if(hitG) return {type:'ground', hit:hitG};
    return null;
  }
  function doPlace(nx, ny){
    const r = castFrom(nx, ny); if(!r) return;
    if(r.type==='ground'){
      addBlock(Math.floor(r.hit.point.x), 0, Math.floor(r.hit.point.z), LC.sel);
    }else{
      const m = r.hit.object, n = r.hit.face.normal;
      addBlock(Math.round(m.position.x-0.5+n.x), Math.round(m.position.y-0.5+n.y), Math.round(m.position.z-0.5+n.z), LC.sel);
    }
  }
  function doBreak(nx, ny){
    const r = castFrom(nx, ny);
    if(r && r.type==='block') removeBlock(r.hit.object);
  }

  /* hotbar */
  $('#lchotbar').addEventListener('click', e=>{
    const b = e.target.closest('.lcswatch'); if(!b) return;
    LC.sel = +b.dataset.b;
    document.querySelectorAll('.lcswatch').forEach(s=>s.classList.toggle('sel', s===b));
  });
  $('#lcreset').addEventListener('click', ()=>{
    if(!confirm('Clear the whole grove?')) return;
    [...LC.blocks.values()].forEach(m=>blockGroup.remove(m));
    LC.blocks.clear(); lcCount(); store.set('lemons.craft', []);
  });

  /* ---------- desktop controls ---------- */
  const cv = renderer.domElement;
  LC.onKeyDown = e=>{
    if(e.code==='Escape' && !document.pointerLockElement){ closeLemoncraft(); return; }
    if(e.code.startsWith('Digit')){ const i=+e.code.slice(5)-1; if(LC_BLOCKS[i]){ LC.sel=i;
      document.querySelectorAll('.lcswatch').forEach((s,j)=>s.classList.toggle('sel', j===i)); } }
    LC.keys[e.code] = true;
    if(['Space','ShiftLeft','ArrowUp','ArrowDown'].includes(e.code)) e.preventDefault();
  };
  LC.onKeyUp = e=>{ LC.keys[e.code] = false; };
  if(!touch){
    window.addEventListener('keydown', LC.onKeyDown);
    window.addEventListener('keyup', LC.onKeyUp);
    cv.addEventListener('click', ()=>{ if(document.pointerLockElement!==cv) cv.requestPointerLock(); });
    cv.addEventListener('mousedown', e=>{
      if(document.pointerLockElement!==cv) return;
      if(e.button===0) doBreak(0,0);
      if(e.button===2) doPlace(0,0);
    });
    document.addEventListener('mousemove', LC.onMouseMove = e=>{
      if(document.pointerLockElement!==cv) return;
      LC.yaw -= e.movementX*0.0024;
      LC.pitch = Math.max(-1.45, Math.min(1.45, LC.pitch - e.movementY*0.0024));
    });
    cv.addEventListener('contextmenu', e=>e.preventDefault());
  }

  /* ---------- touch controls ---------- */
  if(touch){
    const joyEl = $('#lcjoy'), nub = $('#lcjoynub');
    let holdT = null;
    el.addEventListener('touchstart', e=>{
      for(const t of e.changedTouches){
        if(t.target.closest('.lctop,.lchotbar,.lcfly')) continue;
        if(t.clientX < window.innerWidth*0.42 && t.clientY > window.innerHeight*0.5 && !LC.joy){
          LC.joy = {id:t.identifier, x0:t.clientX, y0:t.clientY, dx:0, dy:0};
          joyEl.style.left = (t.clientX-52)+'px'; joyEl.style.top = (t.clientY-52)+'px';
          joyEl.classList.add('on');
        }else if(!LC.look){
          LC.look = {id:t.identifier, x:t.clientX, y:t.clientY, x0:t.clientX, y0:t.clientY, t0:Date.now(), moved:0};
          holdT = setTimeout(()=>{
            if(LC.look && LC.look.moved<10){
              const nx = (LC.look.x0/window.innerWidth)*2-1, ny = -(LC.look.y0/window.innerHeight)*2+1;
              doBreak(nx, ny); if(navigator.vibrate) navigator.vibrate(16);
              LC.look.consumed = true;
            }
          }, 430);
        }
      }
    }, {passive:true});
    el.addEventListener('touchmove', e=>{
      for(const t of e.changedTouches){
        if(LC.joy && t.identifier===LC.joy.id){
          LC.joy.dx = Math.max(-46, Math.min(46, t.clientX-LC.joy.x0));
          LC.joy.dy = Math.max(-46, Math.min(46, t.clientY-LC.joy.y0));
          nub.style.transform = `translate(${LC.joy.dx}px,${LC.joy.dy}px)`;
        }else if(LC.look && t.identifier===LC.look.id){
          const dx = t.clientX-LC.look.x, dy = t.clientY-LC.look.y;
          LC.look.moved += Math.abs(dx)+Math.abs(dy);
          LC.look.x = t.clientX; LC.look.y = t.clientY;
          LC.yaw -= dx*0.005;
          LC.pitch = Math.max(-1.45, Math.min(1.45, LC.pitch - dy*0.005));
        }
      }
    }, {passive:true});
    el.addEventListener('touchend', e=>{
      for(const t of e.changedTouches){
        if(LC.joy && t.identifier===LC.joy.id){
          LC.joy = null; joyEl.classList.remove('on'); nub.style.transform = '';
        }else if(LC.look && t.identifier===LC.look.id){
          clearTimeout(holdT);
          if(!LC.look.consumed && LC.look.moved<10 && Date.now()-LC.look.t0<260){
            const nx = (t.clientX/window.innerWidth)*2-1, ny = -(t.clientY/window.innerHeight)*2+1;
            doPlace(nx, ny);
          }
          LC.look = null;
        }
      }
    }, {passive:true});
    const hold = (id, dir)=>{ const b=$(id); let iv=null;
      b.addEventListener('touchstart', e=>{ e.preventDefault(); LC.vy=dir; }, {passive:false});
      b.addEventListener('touchend', ()=>{ LC.vy=0; });
    };
    hold('#lcup', 1); hold('#lcdown', -1);
  }

  LC.onResize = ()=>{
    camera.aspect = window.innerWidth/window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  };
  window.addEventListener('resize', LC.onResize);

  /* ---------- loop ---------- */
  let lastT = performance.now();
  LC.renderer = renderer; LC.scene = scene;
  function tick(){
    LC.raf = requestAnimationFrame(tick);
    const nowT = performance.now(), dt = Math.min((nowT-lastT)/1000, 0.05), sp = 7.5*dt; lastT = nowT;
    LC.skyClock = (LC.skyClock||0) + dt;
    if(LC.skyClock > 5){ LC.skyClock = 0; updateSky(); }
    let f = 0, s = 0, v = LC.vy;
    if(!touch){
      f = (LC.keys.KeyW||LC.keys.ArrowUp?1:0) - (LC.keys.KeyS||LC.keys.ArrowDown?1:0);
      s = (LC.keys.KeyD?1:0) - (LC.keys.KeyA?1:0);
      v = (LC.keys.Space?1:0) - (LC.keys.ShiftLeft?1:0);
    }else if(LC.joy){
      f = -LC.joy.dy/46; s = LC.joy.dx/46;
    }
    pos.x += (Math.sin(LC.yaw)*-f + Math.cos(LC.yaw)*s) * sp;
    pos.z += (Math.cos(LC.yaw)*-f - Math.sin(LC.yaw)*s) * sp;
    pos.y = Math.max(0.6, Math.min(34, pos.y + v*sp));
    pos.x = Math.max(-49, Math.min(49, pos.x));
    pos.z = Math.max(-49, Math.min(49, pos.z));
    camera.position.copy(pos);
    camera.rotation.set(0,0,0);
    camera.rotateY(LC.yaw); camera.rotateX(LC.pitch);
    renderer.render(scene, camera);
  }
  tick();
}
export function closeLemoncraft(){
  if(!LC.open) return;
  LC.open = false;
  backClosed(closeLemoncraft);
  cancelAnimationFrame(LC.raf);
  clearTimeout(LC.saveT);
  if(LC.blocks.size || store.get('lemons.craft')) {
    store.set('lemons.craft', [...LC.blocks.values()].map(m=>[m.userData.x,m.userData.y,m.userData.z,m.userData.type]));
  }
  window.removeEventListener('keydown', LC.onKeyDown);
  window.removeEventListener('keyup', LC.onKeyUp);
  window.removeEventListener('resize', LC.onResize);
  if(LC.onMouseMove) document.removeEventListener('mousemove', LC.onMouseMove);
  if(document.pointerLockElement) document.exitPointerLock();
  if(LC.renderer){ LC.renderer.dispose(); LC.renderer = null; }
  LC.blocks.clear(); LC.keys = {}; LC.joy = null; LC.look = null; LC.vy = 0;
  const el = $('#lcmodal'); if(el) el.remove();
  document.body.style.overflow = '';
}

