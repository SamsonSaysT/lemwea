import { $, store } from '../util.js';
import { pickLine } from '../ui/says.js';
import { onEsc, offEsc, closeSky, beep, fitCanvas } from './shared.js';

/* =====================================================================
   SECRET DOOR #7: CITRUS MX (click "Next full" in the Moon screen)
   A physics BMX game. Up = gas, Down = brake/reverse, Left/Right = tilt.
   Same beefy Lemons, now on a zest-framed BMX with lemon-slice wheels.
   Two-wheel Verlet physics on authored terrain, six levels, best times.
   ===================================================================== */
const BMX_C = { G:1500, DRIVE:1380, REVERSE:700, WHEEL_R:15, WB:54,
  STEP:1/120, FRICTION:0.989, BRAKE:0.90, REST:0.14, MAXTILT:0.11 };
const BMX = { open:false, raf:0, keys:{}, level:0, terrain:null, bike:null,
  t0:0, time:0, crashT:0, doneT:0, dist:0, quip:null, saveT:null, acc:0 };

/* ---------- levels: authored control points, y-down world ---------- */
const BMX_LEVELS = [
  { name:'Grove Rollers', pal:0, finish:2500, pts:[[0,420],[300,420],[560,380],[820,430],[1080,370],[1360,430],[1650,380],[1950,430],[2250,400],[2600,410],[3000,410]] },
  { name:'The Big Ramp', pal:0, finish:2700, pts:[[0,420],[350,420],[700,400],[950,330],[1080,300],[1140,470],[1450,470],[1750,420],[2050,440],[2380,400],[2800,410],[3200,410]] },
  { name:'Pulp Bumps', pal:2, finish:2900, pts:[[0,420],[300,420],[480,390],[620,430],[760,390],[900,430],[1040,390],[1180,430],[1320,390],[1500,440],[1750,380],[2000,440],[2250,390],[2550,430],[2950,410],[3350,410]] },
  { name:'Juice Pipes', pal:1, finish:3000, pts:[[0,420],[320,420],[600,340],[840,460],[1100,320],[1360,470],[1650,330],[1950,460],[2250,350],[2600,430],[3050,410],[3450,410]] },
  { name:'Fizz Gap', pal:2, finish:3100, pts:[[0,420],[380,420],[700,380],[900,320],[980,300],[1060,520],[1300,520],[1420,330],[1500,310],[1580,540],[1860,540],[2000,420],[2350,400],[2700,430],[3150,410],[3550,410]] },
  { name:'Citric Backbone', pal:1, finish:3600, pts:[[0,420],[300,420],[560,370],[760,430],[930,330],[1010,310],[1090,500],[1330,500],[1520,400],[1700,340],[1850,460],[2050,360],[2180,330],[2260,530],[2520,530],[2700,420],[2950,380],[3250,440],[3650,410],[4050,410]] }
];
const BMX_PALS = [
  { skyT:'#BFE3EE', skyB:'#FFF6D8', dirt:'#8A6B33', top:'#B7E07A', hill:'rgba(78,122,58,.35)' },
  { skyT:'#E8D9B8', skyB:'#FFE9C2', dirt:'#5C5648', top:'#F4CE3E', hill:'rgba(74,68,56,.4)' },
  { skyT:'#F7C98B', skyB:'#FFEFC9', dirt:'#C97B2E', top:'#FBF0B2', hill:'rgba(181,101,29,.3)' }
];

/* Catmull-Rom smoothed heightfield sampled every 8px — authored points in,
   smooth rideable terrain out. Pure + testable. */
function bmxBuildTerrain(level){
  const pts = level.pts, step = 8;
  const maxX = pts[pts.length-1][0];
  const hs = [];
  const cr = (p0,p1,p2,p3,t)=> 0.5*((2*p1) + (-p0+p2)*t + (2*p0-5*p1+4*p2-p3)*t*t + (-p0+3*p1-3*p2+p3)*t*t*t);
  let seg = 0;
  for(let x=0; x<=maxX; x+=step){
    while(seg < pts.length-2 && x > pts[seg+1][0]) seg++;
    const p1 = pts[seg], p2 = pts[Math.min(seg+1, pts.length-1)];
    const p0 = pts[Math.max(seg-1, 0)], p3 = pts[Math.min(seg+2, pts.length-1)];
    const t = (x - p1[0]) / Math.max(1, p2[0]-p1[0]);
    hs.push(cr(p0[1], p1[1], p2[1], p3[1], Math.max(0, Math.min(1, t))));
  }
  return { hs, step, maxX, finish: level.finish, name: level.name, pal: BMX_PALS[level.pal] };
}
function bmxHeightAt(ter, x){
  const fx = Math.max(0, Math.min(ter.maxX-1, x)) / ter.step;
  const i = Math.floor(fx), f = fx - i;
  const a = ter.hs[i], b = ter.hs[Math.min(i+1, ter.hs.length-1)];
  return a + (b-a)*f;
}
function bmxNormalAt(ter, x){
  const d = 6;
  const dy = bmxHeightAt(ter, x+d) - bmxHeightAt(ter, x-d);
  const len = Math.hypot(2*d, dy);
  /* y-down: surface tangent (2d, dy); normal points up-out of ground */
  return { tx:2*d/len, ty:dy/len, nx:dy/len, ny:-2*d/len };
}

/* ---------- bike: two Verlet wheels + rigid rod ---------- */
function bmxSpawnBike(ter){
  const x = 80, y = bmxHeightAt(ter, x) - BMX_C.WHEEL_R - 1;
  return {
    w:[{x:x, y:y, px:x, py:y, contact:false, spin:0},
       (()=>{ const fy = bmxHeightAt(ter, x+BMX_C.WB)-BMX_C.WHEEL_R-1; return {x:x+BMX_C.WB, y:fy, px:x+BMX_C.WB, py:fy, contact:false, spin:0}; })()]
  };
}
function bmxStep(bike, ter, input, dt){
  const ev = {crashed:false, finished:false};
  const [r, f] = bike.w;
  /* integrate (Verlet) */
  for(const w of bike.w){
    const vx = (w.x - w.px) * BMX_C.FRICTION, vy = (w.y - w.py) * BMX_C.FRICTION;
    w.px = w.x; w.py = w.y;
    w.x += vx; w.y += vy + BMX_C.G*dt*dt;
  }
  /* solve rod + ground a few times, interleaved for stability */
  for(const w of bike.w) w.contact = false; /* reset ONCE — solver iterations only ever set it */
  for(let it=0; it<3; it++){
    /* rod constraint */
    let dx = f.x - r.x, dy = f.y - r.y;
    const dist = Math.hypot(dx, dy) || 1;
    const corr = (dist - BMX_C.WB) / dist / 2;
    r.x += dx*corr; r.y += dy*corr;
    f.x -= dx*corr; f.y -= dy*corr;
    /* ground collision per wheel */
    for(const w of bike.w){
      const gy = bmxHeightAt(ter, w.x);
      if(w.y + BMX_C.WHEEL_R > gy - 1){ /* 1px grace so resting wheels stay driveable */
        w.contact = true;
        const pen = w.y + BMX_C.WHEEL_R - gy;
        if(pen > 0){
          const n = bmxNormalAt(ter, w.x);
          w.x += n.nx * pen * 0.6;
          w.y += n.ny * pen;
          /* velocity response: kill most normal velocity, keep tangential */
          let vx = w.x - w.px, vy = w.y - w.py;
          const vn = vx*n.nx + vy*n.ny, vt = vx*n.tx + vy*n.ty;
          const newVn = -vn * BMX_C.REST;
          let newVt = vt;
          if(input.down) newVt *= BMX_C.BRAKE;
          vx = n.nx*newVn + n.tx*newVt;
          vy = n.ny*newVn + n.ty*newVt;
          w.px = w.x - vx; w.py = w.y - vy;
        }
      }
    }
  }
  /* drive: if either wheel has grip, accelerate BOTH wheel masses equally
     along that surface — pure translation, zero drive-torque. This is what
     kills the instant-frontflip: per-wheel thrust was torquing the nose
     down every time the front wheel unweighted over a bump or crest. */
  const dirX = f.x - r.x, dirY = f.y - r.y;
  if(input.up || input.down){
    const gripW = r.contact ? r : (f.contact ? f : null);
    if(gripW){
      const n = bmxNormalAt(ter, gripW.x);
      const sign = (dirX*n.tx + dirY*n.ty) >= 0 ? 1 : -1;
      const a = input.up ? BMX_C.DRIVE : -BMX_C.REVERSE;
      for(const w of bike.w){
        w.x += n.tx * sign * a * dt * dt;
        w.y += n.ty * sign * a * dt * dt;
      }
    }
  }
  /* rotation controller (Trials-style): holding left/right steers the spin
     RATE toward a fixed target; releasing steers it back to zero fast. No
     impulse pile-up, no ringing — rotation is something you hold, not wind up.
     Right = lean forward (nose down), Left = lean back, world-consistent. */
  {
    const ux = dirX, uy = dirY, L = Math.hypot(ux, uy) || 1;
    const px = -uy/L, py = ux/L;
    const relx = (f.x - f.px) - (r.x - r.px), rely = (f.y - f.py) - (r.y - r.py);
    const wPerp = relx*px + rely*py;                     /* + = clockwise spin */
    const grounded = r.contact || f.contact;
    const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    const T = 2.45 * (grounded ? 0.35 : 1);              /* ≈ 5.4 rad/s in the air */
    const targetW = dir * T;
    const rate = dir !== 0 ? 11 : 6;                     /* fast attack, faster stop */
    let delta = (targetW - wPerp) * Math.min(1, rate*dt);
    const CAP = 3.0;                                     /* bump-kick ceiling ≈ 6.7 rad/s */
    if(wPerp + delta > CAP) delta = CAP - wPerp;
    if(wPerp + delta < -CAP) delta = -CAP - wPerp;
    if(delta !== 0){
      const half = delta/2;
      /* velocity change via prev positions: v = x - px */
      f.px -= px*half; f.py -= py*half;
      r.px += px*half; r.py += py*half;
    }
  }
  /* wheel spin (visual) from tangential travel */
  for(const w of bike.w) w.spin += ((w.x - w.px)) / BMX_C.WHEEL_R;
  /* crash: rider head below the surface */
  const head = bmxHeadPos(bike);
  if(head.y > bmxHeightAt(ter, head.x) + 7) ev.crashed = true;
  /* finish: both wheels past the flag */
  if(r.x > ter.finish && f.x > ter.finish) ev.finished = true;
  return ev;
}
function bmxHeadPos(bike){
  const [r, f] = bike.w;
  const mx = (r.x+f.x)/2, my = (r.y+f.y)/2;
  const dx = f.x-r.x, dy = f.y-r.y, len = Math.hypot(dx,dy)||1;
  /* perpendicular "up" from the bike (y-down world → up is -normal) */
  return { x: mx - (-dy/len)*46, y: my - (dx/len)*46 };
}

/* ---------- drawing ---------- */
function bmxDrawWheel(ctx, w){
  ctx.save();
  ctx.translate(w.x, w.y);
  ctx.rotate(w.spin);
  ctx.beginPath(); ctx.arc(0, 0, BMX_C.WHEEL_R, 0, Math.PI*2);
  ctx.fillStyle = '#F4CE3E'; ctx.fill();
  ctx.lineWidth = 2.4; ctx.strokeStyle = '#23241B'; ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, BMX_C.WHEEL_R-4.5, 0, Math.PI*2);
  ctx.fillStyle = '#FFFDF4'; ctx.fill();
  ctx.strokeStyle = '#F4CE3E'; ctx.lineWidth = 2; ctx.lineCap = 'round';
  ctx.beginPath();
  for(let k=0;k<4;k++){ const a = k*Math.PI/4;
    ctx.moveTo(Math.cos(a)*(BMX_C.WHEEL_R-5), Math.sin(a)*(BMX_C.WHEEL_R-5));
    ctx.lineTo(-Math.cos(a)*(BMX_C.WHEEL_R-5), -Math.sin(a)*(BMX_C.WHEEL_R-5)); }
  ctx.stroke();
  ctx.restore();
}
function bmxDrawRig(ctx, bike, crashed, now){
  const [r, f] = bike.w;
  const dx = f.x-r.x, dy = f.y-r.y, len = Math.hypot(dx,dy)||1;
  const ux = dx/len, uy = dy/len;         /* along bike, rear→front */
  const px = -uy, py = ux;                /* bike-down (y-down world) */
  const at = (a,b)=>({x: r.x + ux*a - px*b, y: r.y + uy*a - py*b}); /* a along, b up */
  const crank = at(24, 4), seatTop = at(14, 26), barTop = at(50, 30);
  const INK='#23241B', ZEST='#F4CE3E', RIND='#DDB32A', SKIN='#E5A96B', SHORT='#4E7A3A';
  /* frame */
  ctx.strokeStyle = RIND; ctx.lineWidth = 4.6; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(r.x, r.y); ctx.lineTo(crank.x, crank.y);
  ctx.lineTo(f.x, f.y);
  ctx.moveTo(crank.x, crank.y); ctx.lineTo(seatTop.x, seatTop.y);
  ctx.moveTo(seatTop.x, seatTop.y); ctx.lineTo(r.x, r.y);
  ctx.moveTo(f.x, f.y); ctx.lineTo(barTop.x, barTop.y);
  ctx.stroke();
  ctx.strokeStyle = INK; ctx.lineWidth = 1.4;
  /* seat + handlebar */
  ctx.strokeStyle = INK; ctx.lineWidth = 5; 
  ctx.beginPath(); ctx.moveTo(seatTop.x - ux*7, seatTop.y - uy*7); ctx.lineTo(seatTop.x + ux*7, seatTop.y + uy*7); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(barTop.x - ux*5, barTop.y - uy*5); ctx.lineTo(barTop.x + ux*6, barTop.y + uy*6); ctx.stroke();
  /* rider: seated Lemons — hips on the seat, hands on the bars */
  const hip = at(15, 30), shoulder = at(26, 52), knee = at(30, 16);
  const headC = at(30, 64);
  /* legs to crank */
  ctx.strokeStyle = SKIN; ctx.lineWidth = 7.5; ctx.lineCap='round';
  const pedalA = bike.w[0].spin*0.9;
  const pedal = {x:crank.x + Math.cos(pedalA)*8, y:crank.y + Math.sin(pedalA)*8};
  ctx.beginPath(); ctx.moveTo(hip.x, hip.y); ctx.lineTo(knee.x, knee.y); ctx.lineTo(pedal.x, pedal.y); ctx.stroke();
  /* shorts */
  ctx.strokeStyle = SHORT; ctx.lineWidth = 10;
  ctx.beginPath(); ctx.moveTo(hip.x, hip.y); ctx.lineTo((hip.x+knee.x)/2, (hip.y+knee.y)/2); ctx.stroke();
  /* torso (leaning forward) */
  ctx.strokeStyle = SKIN; ctx.lineWidth = 12;
  ctx.beginPath(); ctx.moveTo(hip.x, hip.y); ctx.lineTo(shoulder.x, shoulder.y); ctx.stroke();
  /* huge arm to the bars */
  ctx.lineWidth = 9;
  ctx.beginPath(); ctx.moveTo(shoulder.x, shoulder.y); ctx.lineTo(barTop.x, barTop.y); ctx.stroke();
  ctx.beginPath(); ctx.arc(shoulder.x, shoulder.y, 6.5, 0, Math.PI*2); ctx.fillStyle=SKIN; ctx.fill();
  ctx.strokeStyle=INK; ctx.lineWidth=1.2; ctx.stroke();
  /* bicep tattoo */
  const tat = {x:(shoulder.x+barTop.x)/2 - ux*6, y:(shoulder.y+barTop.y)/2 - uy*6};
  ctx.beginPath(); ctx.arc(tat.x, tat.y, 2.8, 0, Math.PI*2); ctx.fillStyle=ZEST; ctx.fill();
  ctx.strokeStyle=INK; ctx.lineWidth=0.8; ctx.stroke();
  /* lemon head */
  const ha = Math.atan2(uy, ux);
  ctx.save(); ctx.translate(headC.x, headC.y); ctx.rotate(ha);
  ctx.beginPath(); ctx.ellipse(0, 0, 11.5, 9.2, 0, 0, Math.PI*2);
  ctx.fillStyle = ZEST; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.stroke();
  ctx.beginPath(); ctx.ellipse(12.5, 0, 2.4, 1.7, 0, 0, Math.PI*2); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(-12.5, 0, 2.4, 1.7, 0, 0, Math.PI*2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = SHORT;
  ctx.beginPath(); ctx.moveTo(-2, -8); ctx.quadraticCurveTo(3, -15, 10, -13);
  ctx.quadraticCurveTo(5, -8, -2, -8); ctx.closePath(); ctx.fill();
  ctx.strokeStyle=INK; ctx.lineWidth=1.1; ctx.stroke();
  ctx.fillStyle = INK;
  if(crashed){
    ctx.strokeStyle = INK; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(2,-3); ctx.lineTo(6,1); ctx.moveTo(6,-3); ctx.lineTo(2,1);
    ctx.moveTo(8,-3); ctx.lineTo(11,0); ctx.moveTo(11,-3); ctx.lineTo(8,0); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(6, 4.5, 2.2, 2.8, 0, 0, Math.PI*2); ctx.fill();
  }else{
    ctx.lineWidth = 1.8; ctx.strokeStyle = INK;
    ctx.beginPath(); ctx.moveTo(1,-4.5); ctx.lineTo(5.5,-3.2); ctx.stroke();
    ctx.fillRect(3, -1.8, 2.4, 2.8); ctx.fillRect(8, -1.8, 2.4, 2.8);
    ctx.beginPath(); ctx.moveTo(3.5, 4.4); ctx.lineTo(10, 3.8); ctx.stroke();
  }
  ctx.restore();
  bmxDrawWheel(ctx, r); bmxDrawWheel(ctx, f);
}
function bmxRender(ctx, canvas, now){
  const W = canvas.cssW, H = canvas.cssH;
  ctx.setTransform(canvas.dpr, 0, 0, canvas.dpr, 0, 0);
  const ter = BMX.terrain, pal = ter.pal;
  const [r, f] = BMX.bike.w;
  const bx = (r.x+f.x)/2, by = (r.y+f.y)/2;
  const camX = Math.max(0, Math.min(bx - W*0.38, ter.maxX - W + 40));
  const camY = by - H*0.55;
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, pal.skyT); g.addColorStop(1, pal.skyB);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  /* lemon sun + parallax hills */
  ctx.beginPath(); ctx.arc(W*0.78 - camX*0.05, 90 - camY*0.05, 34, 0, Math.PI*2);
  ctx.fillStyle = '#F4CE3E'; ctx.fill(); ctx.strokeStyle='#23241B'; ctx.lineWidth=2.4; ctx.stroke();
  ctx.fillStyle = pal.hill;
  for(let k=0;k<4;k++){
    const hx = ((k*730 - camX*0.3) % (W+800)) - 400;
    ctx.beginPath(); ctx.arc(hx, H*0.9 - camY*0.25, 240+k*40, Math.PI, 0); ctx.fill();
  }
  /* terrain */
  ctx.beginPath();
  const x0 = Math.max(0, Math.floor(camX/ter.step)-2), x1 = Math.min(ter.hs.length-1, Math.ceil((camX+W)/ter.step)+2);
  ctx.moveTo(x0*ter.step - camX, ter.hs[x0] - camY);
  for(let i=x0+1; i<=x1; i++) ctx.lineTo(i*ter.step - camX, ter.hs[i] - camY);
  ctx.lineTo(x1*ter.step - camX, H+40); ctx.lineTo(x0*ter.step - camX, H+40);
  ctx.closePath();
  ctx.fillStyle = pal.dirt; ctx.fill();
  ctx.strokeStyle = pal.top; ctx.lineWidth = 5; ctx.lineCap='round';
  ctx.beginPath();
  ctx.moveTo(x0*ter.step - camX, ter.hs[x0] - camY);
  for(let i=x0+1; i<=x1; i++) ctx.lineTo(i*ter.step - camX, ter.hs[i] - camY);
  ctx.stroke();
  /* finish flag */
  const fgx = ter.finish - camX, fgy = bmxHeightAt(ter, ter.finish) - camY;
  if(fgx > -40 && fgx < W+40){
    ctx.strokeStyle = '#23241B'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(fgx, fgy); ctx.lineTo(fgx, fgy-56); ctx.stroke();
    ctx.fillStyle = '#F4CE3E';
    ctx.beginPath(); ctx.moveTo(fgx+2, fgy-56); ctx.lineTo(fgx+30, fgy-48); ctx.lineTo(fgx+2, fgy-40); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(35,36,27,.6)'; ctx.lineWidth = 1.2; ctx.stroke();
  }
  ctx.save(); ctx.translate(-camX, -camY);
  bmxDrawRig(ctx, BMX.bike, BMX.crashT > 0, now);
  ctx.restore();
  /* quip */
  if(BMX.quip && BMX.quip.t > 0){
    ctx.globalAlpha = Math.min(1, BMX.quip.t);
    ctx.font = '700 16px Instrument Sans, sans-serif'; ctx.textAlign = 'center';
    ctx.fillStyle = '#23241B';
    ctx.fillText(BMX.quip.text, bx - camX, by - camY - 92);
    ctx.globalAlpha = 1;
  }
}

/* ---------- lifecycle ---------- */
const BMX_CRASH_QUIPS = ['face, meet grove','the helmet was cosmetic anyway','citrus down. citrus down.','physics remains undefeated','sponsors, look away'];
function bmxLoadLevel(i){
  BMX.level = Math.max(0, Math.min(BMX_LEVELS.length-1, i));
  BMX.terrain = bmxBuildTerrain(BMX_LEVELS[BMX.level]);
  BMX.bike = bmxSpawnBike(BMX.terrain);
  BMX.t0 = performance.now(); BMX.time = 0; BMX.crashT = 0; BMX.doneT = 0; BMX.quip = null;
  const lv = $('#bmxlevel'); if(lv) lv.textContent = `${BMX.level+1}/${BMX_LEVELS.length} \u00b7 ${BMX_LEVELS[BMX.level].name}`;
  const bt = $('#bmxbest'); if(bt){
    const best = (store.get('lemons.bmx')?.best||{})[BMX.level];
    bt.textContent = best ? (best/1000).toFixed(1)+'s best' : '\u2014';
  }
}
export function openBmx(){
  if(BMX.open) return;
  closeSky();
  BMX.open = true;
  const saved = store.get('lemons.bmx');
  const startLevel = saved?.level || 0;
  const touch = 'ontouchstart' in window;
  const el = document.createElement('div');
  el.id = 'bmxmodal';
  el.innerHTML = `
    <canvas id="bmxcanvas"></canvas>
    <div class="lctop">
      <span class="mstitle">CITRUS MX<span class="dot">.</span></span>
      <span class="asctag" id="bmxlevel"></span>
      <span style="flex:1"></span>
      <button class="linkish" id="bmxprev" aria-label="Previous level">&lsaquo; prev</button>
      <button class="linkish" id="bmxretry">retry</button>
      <button class="linkish" id="bmxnext" aria-label="Next level">next &rsaquo;</button>
      <button class="modalclose lcclose" id="bmxclose" aria-label="Close">&times;</button>
    </div>
    <div class="ascstats">
      <span><b id="bmxtime">0.0</b>s</span>
      <span id="bmxbest">\u2014</span>
    </div>
    <p class="lchint">${touch
      ? 'right side: gas / brake \u00b7 left side: tilt \u00b7 land on the wheels, not the head'
      : '\u2191 gas \u00b7 \u2193 brake/reverse \u00b7 \u2190\u2192 tilt \u00b7 R retry \u00b7 land on the wheels, not the head'}</p>
    ${touch ? `<div class="bmxpad bmxpad-l">
      <button id="bmxtl" aria-label="Tilt left">&#8634;</button>
      <button id="bmxtr" aria-label="Tilt right">&#8635;</button>
    </div>
    <div class="bmxpad bmxpad-r">
      <button id="bmxbrake" aria-label="Brake">&#9660;</button>
      <button id="bmxgas" aria-label="Gas">&#9650;</button>
    </div>` : ''}`;
  document.body.appendChild(el);
  document.body.style.overflow = 'hidden';
  $('#bmxclose').addEventListener('click', closeBmx);
  $('#bmxretry').addEventListener('click', ()=>bmxLoadLevel(BMX.level));
  $('#bmxprev').addEventListener('click', ()=>bmxLoadLevel(BMX.level-1));
  $('#bmxnext').addEventListener('click', ()=>bmxLoadLevel(BMX.level+1));
  onEsc(closeBmx);

  BMX.onKeyDown = e=>{
    if(e.code==='ArrowUp'||e.code==='KeyW') BMX.keys.up = true;
    if(e.code==='ArrowDown'||e.code==='KeyS') BMX.keys.down = true;
    if(e.code==='ArrowLeft'||e.code==='KeyA') BMX.keys.left = true;
    if(e.code==='ArrowRight'||e.code==='KeyD') BMX.keys.right = true;
    if(e.code==='KeyR') bmxLoadLevel(BMX.level);
    if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(e.code)) e.preventDefault();
  };
  BMX.onKeyUp = e=>{
    if(e.code==='ArrowUp'||e.code==='KeyW') BMX.keys.up = false;
    if(e.code==='ArrowDown'||e.code==='KeyS') BMX.keys.down = false;
    if(e.code==='ArrowLeft'||e.code==='KeyA') BMX.keys.left = false;
    if(e.code==='ArrowRight'||e.code==='KeyD') BMX.keys.right = false;
  };
  window.addEventListener('keydown', BMX.onKeyDown);
  window.addEventListener('keyup', BMX.onKeyUp);
  if(touch){
    const hold = (id, key)=>{
      const b = $(id);
      b.addEventListener('touchstart', e=>{ e.preventDefault(); BMX.keys[key] = true; }, {passive:false});
      b.addEventListener('touchend', e=>{ e.preventDefault(); BMX.keys[key] = false; }, {passive:false});
      b.addEventListener('touchcancel', ()=>{ BMX.keys[key] = false; });
    };
    hold('#bmxgas','up'); hold('#bmxbrake','down'); hold('#bmxtl','left'); hold('#bmxtr','right');
  }
  bmxLoadLevel(startLevel);
  bmxStartLoop();
}
function bmxStartLoop(){
  const canvas = $('#bmxcanvas'), ctx = canvas.getContext('2d');
  function resize(){ fitCanvas(canvas, ctx); }
  resize();
  BMX.onResize = resize;
  window.addEventListener('resize', resize);
  let last = performance.now();
  function tick(now){
    BMX.raf = requestAnimationFrame(tick);
    const dt = Math.min((now-last)/1000, 0.05); last = now;
    if(BMX.crashT > 0){
      BMX.crashT -= dt;
      if(BMX.crashT <= 0) bmxLoadLevel(BMX.level);
    }else if(BMX.doneT > 0){
      BMX.doneT -= dt;
      if(BMX.doneT <= 0){
        if(BMX.level < BMX_LEVELS.length-1) bmxLoadLevel(BMX.level+1);
        else { bmxLoadLevel(0); BMX.quip = {text:'FULL SEND COMPLETE. TOUR RESTARTS.', t:2.2}; }
        bmxSaveProgress();
      }
    }else{
      BMX.time = now - BMX.t0;
      BMX.acc += dt;
      while(BMX.acc >= BMX_C.STEP){
        BMX.acc -= BMX_C.STEP;
        const ev = bmxStep(BMX.bike, BMX.terrain, BMX.keys, BMX_C.STEP);
        if(ev.crashed){
          BMX.crashT = 1.0;
          BMX.quip = {text: pickLine(BMX_CRASH_QUIPS, Math.floor(now)), t:1.4};
          beep(120, 55, 0.16, 'sine', 0.09);
          break;
        }
        if(ev.finished){
          BMX.doneT = 1.4;
          const secs = BMX.time;
          const data = store.get('lemons.bmx') || {level:0, best:{}};
          data.best = data.best || {};
          if(!data.best[BMX.level] || secs < data.best[BMX.level]) data.best[BMX.level] = Math.round(secs);
          data.level = Math.min(BMX.level+1, BMX_LEVELS.length-1);
          store.set('lemons.bmx', data);
          BMX.quip = {text:`CLEARED IN ${(secs/1000).toFixed(1)}s. EASY SQUEEZE.`, t:1.6};
          beep(320, 640, 0.22, 'triangle', 0.07);
          break;
        }
      }
    }
    if(BMX.quip) BMX.quip.t -= dt;
    const t = $('#bmxtime'); if(t) t.textContent = (BMX.time/1000).toFixed(1);
    bmxRender(ctx, canvas, now/1000);
  }
  BMX.raf = requestAnimationFrame(tick);
}
function bmxSaveProgress(){
  clearTimeout(BMX.saveT);
  BMX.saveT = setTimeout(()=>{
    const data = store.get('lemons.bmx') || {best:{}};
    data.level = BMX.level;
    store.set('lemons.bmx', data);
  }, 300);
}
export function closeBmx(){
  if(!BMX.open) return;
  BMX.open = false;
  cancelAnimationFrame(BMX.raf);
  clearTimeout(BMX.saveT);
  const data = store.get('lemons.bmx') || {best:{}};
  data.level = BMX.level;
  store.set('lemons.bmx', data);
  window.removeEventListener('keydown', BMX.onKeyDown);
  window.removeEventListener('keyup', BMX.onKeyUp);
  window.removeEventListener('resize', BMX.onResize);
  offEsc(closeBmx);
  BMX.keys = {};
  const el = $('#bmxmodal'); if(el) el.remove();
  document.body.style.overflow = '';
}
