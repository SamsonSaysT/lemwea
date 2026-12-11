import { $, store } from '../util.js';
import { onEsc, offEsc, closeSky, beep, fitCanvas } from './shared.js';

/* =====================================================================
   SECRET DOOR #6: SOUR ASCENT v3 (click "Next new" in the Moon screen)
   Endless bounce-climber. Lemons is always bouncing; steer him left and
   right (tilt your phone, hold a side, or use arrow keys) onto platforms
   and climb forever. Springs launch, brown ledges crumble, sour flies
   want you dead unless you land on their heads. Fall off the bottom and
   the run ends. Points = how high you got. Best score sticks around.
   ===================================================================== */
const JMP_C = { G:2400, BOUNCE:1120, SPRING:1800, VXMAX:560, STEER:13,
  TILT_SENS:20, LOGICAL_W:500, DEATH_BELOW:640, STEP:1/120, PLAT_H:14 };
const ASC = { open:false, raf:0, keys:{}, touchDir:0, gamma:null, tiltOn:false,
  p:null, plats:[], foes:[], cam:0, genY:0, foeY:1200, dead:false,
  score:0, best:0, anim:{landT:0}, quip:null, acc:0, rng:null, saveT:null };

/* zone palettes cycle forever as you climb */
const ASC_ZONES = [
  { name:'The Lemon Grove',   skyT:'#BFE3EE', skyB:'#FFF6D8', plat:'#8A6B33', platTop:'#B7E07A', dust:'rgba(255,253,244,.7)' },
  { name:'The Juice Factory', skyT:'#E8D9B8', skyB:'#FFE9C2', plat:'#5C5648', platTop:'#F4CE3E', dust:'rgba(35,36,27,.14)' },
  { name:'The Pulp Caves',    skyT:'#7A4A22', skyB:'#C97B2E', plat:'#E0972C', platTop:'#FBF0B2', dust:'rgba(244,206,62,.75)' },
  { name:'The Freezer Aisle', skyT:'#274A5C', skyB:'#9FD8E8', plat:'#7FB6C9', platTop:'#FFFDF4', dust:'rgba(255,253,244,.8)' }
];
function ascZoneFor(y){ return ASC_ZONES[Math.floor(Math.max(0,y)/1700) % ASC_ZONES.length]; }

/* ---------- world generation: pure + testable ---------- */
function jmpRng(seed){
  return function(){ seed |= 0; seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
function jmpDifficulty(y){ return Math.min(1, y/9000); } /* 0 → 1 over the first 900 pts */
function jmpMakePlat(rng, y, lastSolidY){
  const d = jmpDifficulty(y);
  const w = 96 - d*38;
  const x = (rng()*2-1) * (JMP_C.LOGICAL_W/2 - w/2 - 8);
  let type = 'n';
  const roll = rng();
  const mustSolid = (y - lastSolidY) > 150; /* breakables only allowed close above a solid */ /* never strand the player on crumble-only gaps */
  if(!mustSolid){
    if(roll < 0.06 + d*0.14) type = 'b';           /* breakable */
    else if(roll < 0.06 + d*0.14 + d*0.22) type = 'm'; /* moving */
  }
  const pl = { x, y, w, type, broken:false, phase: rng()*Math.PI*2, amp: 40 + rng()*70, spd: 0.9 + rng()*0.9, cx:x };
  pl.spring = type === 'n' && rng() < 0.08;
  return pl;
}
function jmpGenerateTo(targetY){
  while(ASC.genY < targetY){
    const d = jmpDifficulty(ASC.genY);
    ASC.genY += 70 + ASC.rng()*(60 + d*100);            /* single hop: 70–230px */
    ASC.genY = Math.min(ASC.genY, (ASC.lastSolidY||0) + 235); /* never outrun the bounce (261px) */
    const pl = jmpMakePlat(ASC.rng, ASC.genY, ASC.lastSolidY||0);
    ASC.plats.push(pl);
    if(pl.type !== 'b') ASC.lastSolidY = pl.y;
    if(ASC.genY > 1100 && ASC.genY > ASC.foeY){
      ASC.foeY = ASC.genY + 800 + ASC.rng()*900 * (1.4 - d*0.6);
      ASC.foes.push({ x:(ASC.rng()*2-1)*(JMP_C.LOGICAL_W/2-40), y:ASC.genY + 60,
        phase: ASC.rng()*Math.PI*2, amp: 30 + ASC.rng()*50, dead:false });
    }
  }
  /* cull what's far below the camera */
  ASC.plats = ASC.plats.filter(pl=> pl.y > ASC.cam - 1400);
  ASC.foes = ASC.foes.filter(f=> f.y > ASC.cam - 1400);
}

/* ---------- physics: fixed step, pure enough to test ---------- */
function jmpWrap(x){
  const half = JMP_C.LOGICAL_W/2;
  if(x < -half) return x + JMP_C.LOGICAL_W;
  if(x > half) return x - JMP_C.LOGICAL_W;
  return x;
}
function jmpStep(p, plats, foes, dt, now){
  const ev = { bounced:false, spring:false, broke:false, stomped:false, died:false };
  const prevY = p.y;
  p.vy -= JMP_C.G*dt;
  p.y += p.vy*dt;
  p.x = jmpWrap(p.x + p.vx*dt);
  /* platform bounce: only while falling, only crossing the top this step */
  if(p.vy < 0){
    for(const pl of plats){
      if(pl.broken) continue;
      const px = pl.type==='m' ? pl.cx + Math.sin(now*pl.spd + pl.phase)*pl.amp : pl.x;
      const top = pl.y + JMP_C.PLAT_H;
      if(prevY >= top && p.y <= top && Math.abs(p.x - px) < pl.w/2 + 14){
        if(pl.type === 'b'){ pl.broken = true; ev.broke = true; continue; } /* crumbles, no bounce */
        p.y = top;
        p.vy = pl.spring ? JMP_C.SPRING : JMP_C.BOUNCE;
        ev.bounced = true; ev.spring = pl.spring;
        break;
      }
    }
  }
  /* sour flies: player spans feet (p.y) to head (~p.y+58 core) */
  for(const f of foes){
    if(f.dead) continue;
    const fx = f.x + Math.sin(now*1.3 + f.phase)*f.amp;
    if(Math.abs(p.x - fx) < 26 && p.y < f.y + 14 && p.y + 58 > f.y - 12){
      if(p.vy < 0 && p.y > f.y){ f.dead = true; p.vy = JMP_C.BOUNCE*1.05; ev.stomped = true; }
      else ev.died = true;
    }
  }
  return ev;
}

/* ---------- Lemons, mid-flight forever ---------- */
function ascDrawLemons(ctx, sx, sy, p, now){
  const panic = p.vy < -900;
  const rising = p.vy > 60;
  const landSquash = Math.max(0, ASC.anim.landT) / 0.12;
  const lean = Math.max(-1, Math.min(1, p.vx/JMP_C.VXMAX)) * 0.2;
  const sYs = landSquash > 0 ? 0.82 : 1;
  const sXs = landSquash > 0 ? 1.15 : 1;
  const SKIN='#E5A96B', SKIND='#C98A4E', SHORT='#4E7A3A', INK='#23241B', ZEST='#F4CE3E', SNK='#FFFDF4';
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(lean);
  ctx.scale(p.facing||1, 1);
  ctx.scale(sXs, sYs);
  /* sneakers */
  ctx.fillStyle = SNK;
  ctx.fillRect(-15, -7, 14, 7); ctx.fillRect(1, -7, 14, 7);
  ctx.strokeStyle = INK; ctx.lineWidth = 1.6;
  ctx.strokeRect(-15, -7, 14, 7); ctx.strokeRect(1, -7, 14, 7);
  ctx.fillStyle = ZEST; ctx.fillRect(-15, -4.5, 14, 2); ctx.fillRect(1, -4.5, 14, 2);
  /* legs — tucked slightly when rising */
  const tuck = rising ? 4 : 0;
  ctx.fillStyle = SKIN;
  ctx.fillRect(-11, -21+tuck, 9, 15-tuck); ctx.fillRect(2, -21+tuck, 9, 15-tuck);
  /* shorts */
  ctx.fillStyle = SHORT;
  ctx.beginPath();
  ctx.moveTo(-14, -34); ctx.lineTo(14, -34); ctx.lineTo(16, -20); ctx.lineTo(3, -20);
  ctx.lineTo(0, -26); ctx.lineTo(-3, -20); ctx.lineTo(-16, -20); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = INK; ctx.lineWidth = 1.4; ctx.stroke();
  ctx.fillStyle = INK; ctx.fillRect(-14, -35, 28, 3);
  /* torso */
  ctx.fillStyle = SKIN;
  ctx.beginPath();
  ctx.moveTo(-10, -34); ctx.lineTo(-18, -56); ctx.lineTo(18, -56); ctx.lineTo(10, -34);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = INK; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.strokeStyle = SKIND; ctx.lineWidth = 1.3;
  ctx.beginPath(); ctx.moveTo(-9,-50); ctx.lineTo(-1,-48); ctx.moveTo(9,-50); ctx.lineTo(1,-48);
  ctx.moveTo(-4,-44); ctx.lineTo(4,-44); ctx.stroke();
  /* arms: up while rising, flail in panic, braced otherwise */
  ctx.fillStyle = SKIN; ctx.strokeStyle = INK;
  function arm(side){
    const sh = {x:side*16, y:-53};
    let el, fi;
    if(rising){ el = {x:side*23, y:-62}; fi = {x:side*17, y:-75}; }
    else if(panic){ const w = Math.sin(now*14 + side); el = {x:side*(22+w*3), y:-52+w*8}; fi = {x:side*(26-w*4), y:-63+w*11}; }
    else { el = {x:side*23, y:-46}; fi = {x:side*19, y:-56}; }
    ctx.beginPath(); ctx.arc(sh.x, sh.y, 7.5, 0, Math.PI*2); ctx.fill();
    ctx.lineWidth = 1.4; ctx.stroke();
    ctx.lineCap = 'round';
    ctx.strokeStyle = SKIN; ctx.lineWidth = 11;
    ctx.beginPath(); ctx.moveTo(sh.x, sh.y); ctx.lineTo(el.x, el.y); ctx.stroke();
    ctx.lineWidth = 8.5;
    ctx.beginPath(); ctx.moveTo(el.x, el.y); ctx.lineTo(fi.x, fi.y); ctx.stroke();
    ctx.strokeStyle = INK; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(fi.x, fi.y, 5, 0, Math.PI*2); ctx.fillStyle = SKIN; ctx.fill(); ctx.stroke();
    return {sh, el};
  }
  const aR = arm(1), aL = arm(-1);
  /* tattoos */
  const tat = {x:(aL.sh.x+aL.el.x)/2, y:(aL.sh.y+aL.el.y)/2};
  ctx.beginPath(); ctx.arc(tat.x, tat.y, 3, 0, Math.PI*2); ctx.fillStyle = ZEST; ctx.fill();
  ctx.strokeStyle = INK; ctx.lineWidth = 0.9; ctx.stroke();
  /* head */
  const hy = -66;
  ctx.beginPath(); ctx.ellipse(0, hy, 12.5, 10, 0, 0, Math.PI*2);
  ctx.fillStyle = ZEST; ctx.fill();
  ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.stroke();
  ctx.beginPath(); ctx.ellipse(-13.5, hy, 2.6, 1.9, 0, 0, Math.PI*2); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(13.5, hy, 2.6, 1.9, 0, 0, Math.PI*2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = SHORT;
  ctx.beginPath(); ctx.moveTo(3, hy-9); ctx.quadraticCurveTo(9, hy-17, 16, hy-14);
  ctx.quadraticCurveTo(11, hy-9, 3, hy-9); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = INK; ctx.lineWidth = 1.2; ctx.stroke();
  ctx.fillStyle = INK;
  if(panic){
    ctx.fillStyle = '#FFFDF4';
    ctx.beginPath(); ctx.arc(2, hy-2, 3.4, 0, Math.PI*2); ctx.fill();
    ctx.beginPath(); ctx.arc(9, hy-2, 3.4, 0, Math.PI*2); ctx.fill();
    ctx.fillStyle = INK;
    ctx.beginPath(); ctx.arc(2.6, hy-1.6, 1.4, 0, Math.PI*2); ctx.fill();
    ctx.beginPath(); ctx.arc(9.6, hy-1.6, 1.4, 0, Math.PI*2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(6, hy+4.5, 2.6, 3.4, 0, 0, Math.PI*2); ctx.fill();
  }else{
    ctx.lineWidth = 2; ctx.strokeStyle = INK;
    ctx.beginPath(); ctx.moveTo(-1, hy-5.5); ctx.lineTo(4.5, hy-4); ctx.moveTo(11.5, hy-5.5); ctx.lineTo(6.5, hy-4); ctx.stroke();
    ctx.fillRect(1.5, hy-2.5, 2.6, 3.2); ctx.fillRect(7.5, hy-2.5, 2.6, 3.2);
    ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(2, hy+5); ctx.lineTo(10, hy+4.4); ctx.stroke();
  }
  ctx.restore();
}

/* ---------- render ---------- */
function jmpDrawPlat(ctx, pl, sx, sy, zone, s){
  const w = pl.w*s, h = JMP_C.PLAT_H*s;
  if(pl.type === 'b'){
    ctx.globalAlpha = pl.broken ? 0.25 : 1;
    ctx.fillStyle = '#8A6B33';
    ctx.fillRect(sx-w/2, sy, w, h);
    ctx.strokeStyle = 'rgba(35,36,27,.5)'; ctx.lineWidth = 1.4;
    ctx.strokeRect(sx-w/2, sy, w, h);
    ctx.beginPath();
    ctx.moveTo(sx-w*0.22, sy); ctx.lineTo(sx-w*0.1, sy+h*0.6); ctx.lineTo(sx+w*0.05, sy+h*0.3); ctx.lineTo(sx+w*0.2, sy+h);
    ctx.stroke();
    ctx.globalAlpha = 1;
    return;
  }
  ctx.fillStyle = zone.plat;
  ctx.fillRect(sx-w/2, sy, w, h);
  ctx.strokeStyle = 'rgba(35,36,27,.4)'; ctx.lineWidth = 1.4;
  ctx.strokeRect(sx-w/2, sy, w, h);
  ctx.fillStyle = zone.platTop;
  ctx.fillRect(sx-w/2, sy, w, 4*s);
  if(pl.type === 'm'){
    ctx.fillStyle = 'rgba(35,36,27,.55)';
    ctx.beginPath(); ctx.moveTo(sx-w/2+5, sy+h/2); ctx.lineTo(sx-w/2+11, sy+3); ctx.lineTo(sx-w/2+11, sy+h-3); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(sx+w/2-5, sy+h/2); ctx.lineTo(sx+w/2-11, sy+3); ctx.lineTo(sx+w/2-11, sy+h-3); ctx.closePath(); ctx.fill();
  }
  if(pl.spring){
    ctx.strokeStyle = '#23241B'; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(sx-7, sy); ctx.lineTo(sx-4, sy-6); ctx.lineTo(sx, sy-2); ctx.lineTo(sx+4, sy-8); ctx.lineTo(sx+7, sy-4);
    ctx.stroke();
    ctx.fillStyle = '#F4CE3E';
    ctx.fillRect(sx-9, sy-12, 18, 4);
    ctx.strokeStyle = 'rgba(35,36,27,.6)'; ctx.lineWidth = 1.2;
    ctx.strokeRect(sx-9, sy-12, 18, 4);
  }
}
function jmpDrawFoe(ctx, f, sx, sy, now){
  const bob = Math.sin(now*5 + f.phase)*3;
  ctx.save(); ctx.translate(sx, sy+bob);
  const flap = Math.sin(now*22 + f.phase)*0.5;
  ctx.fillStyle = 'rgba(244,206,62,.85)';
  ctx.beginPath(); ctx.ellipse(-14, -6, 9, 4.5, -0.5+flap, 0, Math.PI*2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(14, -6, 9, 4.5, 0.5-flap, 0, Math.PI*2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(0, 0, 12, 10, 0, 0, Math.PI*2);
  ctx.fillStyle = '#23241B'; ctx.fill();
  ctx.strokeStyle = '#F4CE3E'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(-8, 3); ctx.lineTo(8, 3); ctx.stroke(); /* sour stripe */
  ctx.fillStyle = '#FFFDF4';
  ctx.beginPath(); ctx.arc(-4, -3, 2.8, 0, Math.PI*2); ctx.fill();
  ctx.beginPath(); ctx.arc(4, -3, 2.8, 0, Math.PI*2); ctx.fill();
  ctx.fillStyle = '#23241B';
  ctx.beginPath(); ctx.arc(-3.4, -2.6, 1.2, 0, Math.PI*2); ctx.fill();
  ctx.beginPath(); ctx.arc(4.6, -2.6, 1.2, 0, Math.PI*2); ctx.fill();
  ctx.restore();
}
function jmpRender(ctx, canvas, now){
  const W = canvas.cssW, H = canvas.cssH;
  ctx.setTransform(canvas.dpr, 0, 0, canvas.dpr, 0, 0);
  const zone = ascZoneFor(ASC.cam);
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, zone.skyT); g.addColorStop(1, zone.skyB);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  const s = Math.min(W / JMP_C.LOGICAL_W, 1.6);
  const camX = W/2, camY = H*0.55;
  const toS = (x, y) => [camX + x*s, camY - (y - ASC.cam)*s];
  /* faint zone dust */
  ctx.fillStyle = zone.dust;
  for(let k=0;k<14;k++){
    const dy = ((k*473 + now*22) % 2200);
    const [dxs, dys] = toS(((k*197)%JMP_C.LOGICAL_W)-JMP_C.LOGICAL_W/2, ASC.cam - 900 + dy);
    if(dys>-10 && dys<H+10){ ctx.beginPath(); ctx.arc(dxs, dys, 1.6+((k*7)%3), 0, Math.PI*2); ctx.fill(); }
  }
  for(const pl of ASC.plats){
    const px = pl.type==='m' ? pl.cx + Math.sin(now*pl.spd + pl.phase)*pl.amp : pl.x;
    const [sx, sy] = toS(px, pl.y + JMP_C.PLAT_H);
    if(sy < -30 || sy > H+30) continue;
    jmpDrawPlat(ctx, pl, sx, sy, ascZoneFor(pl.y), s);
  }
  for(const f of ASC.foes){
    if(f.dead) continue;
    const fx = f.x + Math.sin(now*1.3 + f.phase)*f.amp;
    const [sx, sy] = toS(fx, f.y);
    if(sy < -40 || sy > H+40) continue;
    jmpDrawFoe(ctx, f, sx, sy, now);
  }
  const [psx, psy] = toS(ASC.p.x, ASC.p.y);
  ascDrawLemons(ctx, psx, psy, ASC.p, now);
  if(ASC.quip && ASC.quip.t > 0){
    ctx.globalAlpha = Math.min(1, ASC.quip.t);
    ctx.font = '700 15px Instrument Sans, sans-serif'; ctx.textAlign = 'center';
    ctx.fillStyle = '#23241B';
    ctx.fillText(ASC.quip.text, psx, psy - 96*Math.min(s,1));
    ctx.globalAlpha = 1;
  }
  if(ASC.dead){
    ctx.fillStyle = 'rgba(21,21,15,.55)'; ctx.fillRect(0,0,W,H);
    ctx.textAlign = 'center'; ctx.fillStyle = '#FFFDF4';
    ctx.font = '640 34px Fraunces, Georgia, serif';
    ctx.fillText('SQUEEZED.', W/2, H*0.42);
    ctx.font = '600 16px Instrument Sans, sans-serif';
    ctx.fillText(`${ASC.score} pts \u00b7 best ${ASC.best}`, W/2, H*0.42 + 32);
    ctx.font = '500 13px Instrument Sans, sans-serif';
    ctx.fillStyle = 'rgba(255,253,244,.75)';
    ctx.fillText('ontouchstart' in window ? 'tap to re-climb' : 'space to re-climb', W/2, H*0.42 + 58);
  }
}

/* ---------- lifecycle ---------- */
const JMP_DEATH_QUIPS = ['gravity is a hater','the flies unionized','MY GAINS!','citrus has fallen'];
function jmpReset(){
  ASC.p = { x:0, y:40, vx:0, vy:JMP_C.BOUNCE, facing:1 };
  ASC.plats = [{ x:0, y:0, w:170, type:'n', broken:false, spring:false, cx:0, phase:0, amp:0, spd:0 }];
  ASC.foes = [];
  ASC.cam = 0; ASC.genY = 0; ASC.foeY = 1200; ASC.lastSolidY = 0;
  ASC.dead = false; ASC.score = 0; ASC.quip = null; ASC.acc = 0;
  ASC.rng = jmpRng((Date.now() & 0xffff) | 1); /* fresh tower every run */
  jmpGenerateTo(2400);
}
export function openAscent(){
  if(ASC.open) return;
  closeSky();
  ASC.open = true;
  ASC.best = (store.get('lemons.jump')?.best) || 0;
  jmpReset();
  const touch = 'ontouchstart' in window;
  const needsTiltPerm = touch && typeof DeviceOrientationEvent !== 'undefined'
    && typeof DeviceOrientationEvent.requestPermission === 'function';
  const el = document.createElement('div');
  el.id = 'ascmodal';
  el.innerHTML = `
    <canvas id="asccanvas"></canvas>
    <div class="lctop">
      <span class="mstitle">SOUR ASCENT<span class="dot">.</span></span>
      <span class="asctag">endless citrus bounce</span>
      <span style="flex:1"></span>
      ${needsTiltPerm ? '<button class="linkish" id="asctilt">enable tilt</button>' : ''}
      <button class="modalclose lcclose" id="ascclose" aria-label="Close">&times;</button>
    </div>
    <div class="ascstats">
      <span><b id="ascpts">0</b> pts</span>
      <span><b id="ascbest">${ASC.best}</b> best</span>
      <span id="asczone">${ASC_ZONES[0].name}</span>
    </div>
    <p class="lchint">${touch
      ? (needsTiltPerm ? 'tilt to steer (tap enable tilt) \u00b7 or hold a side of the screen \u00b7 bounce on heads, dodge the rest'
                       : 'tilt to steer \u00b7 or hold a side of the screen \u00b7 bounce on heads, dodge the rest')
      : '\u2190\u2192 or A/D to steer \u00b7 wrap around the edges \u00b7 bounce on heads, dodge the rest'}</p>`;
  document.body.appendChild(el);
  document.body.style.overflow = 'hidden';
  $('#ascclose').addEventListener('click', closeAscent);
  onEsc(closeAscent);

  ASC.onKeyDown = e=>{
    if(e.code==='ArrowLeft'||e.code==='KeyA') ASC.keys.left = true;
    if(e.code==='ArrowRight'||e.code==='KeyD') ASC.keys.right = true;
    if((e.code==='Space'||e.code==='Enter') && ASC.dead) jmpReset();
    if(['ArrowLeft','ArrowRight','Space','ArrowUp','ArrowDown'].includes(e.code)) e.preventDefault();
  };
  ASC.onKeyUp = e=>{
    if(e.code==='ArrowLeft'||e.code==='KeyA') ASC.keys.left = false;
    if(e.code==='ArrowRight'||e.code==='KeyD') ASC.keys.right = false;
  };
  window.addEventListener('keydown', ASC.onKeyDown);
  window.addEventListener('keyup', ASC.onKeyUp);

  ASC.onTilt = e=>{ if(e.gamma != null){ ASC.gamma = e.gamma; ASC.tiltOn = true; } };
  if(touch){
    if(needsTiltPerm){
      $('#asctilt').addEventListener('click', ()=>{
        DeviceOrientationEvent.requestPermission().then(res=>{
          if(res === 'granted'){ window.addEventListener('deviceorientation', ASC.onTilt); $('#asctilt').remove(); }
        }).catch(()=>{});
      });
    }else{
      window.addEventListener('deviceorientation', ASC.onTilt);
    }
    /* fallback / additional: hold a side of the screen to steer, tap to restart */
    el.addEventListener('touchstart', e=>{
      if(e.target.closest('.lctop')) return;
      if(ASC.dead){ jmpReset(); return; }
      const t = e.changedTouches[0];
      ASC.touchDir = t.clientX < window.innerWidth/2 ? -1 : 1;
    }, {passive:true});
    el.addEventListener('touchend', ()=>{ ASC.touchDir = 0; }, {passive:true});
    el.addEventListener('touchcancel', ()=>{ ASC.touchDir = 0; }, {passive:true});
  }
  jmpStartLoop();
}
function jmpStartLoop(){
  const canvas = $('#asccanvas'), ctx = canvas.getContext('2d');
  function resize(){ fitCanvas(canvas, ctx); }
  resize();
  ASC.onResize = resize;
  window.addEventListener('resize', resize);
  let last = performance.now();
  function tick(now){
    ASC.raf = requestAnimationFrame(tick);
    const dt = Math.min((now-last)/1000, 0.05); last = now;
    const t = now/1000;
    if(!ASC.dead){
      /* steering: tilt beats touch-hold beats keys, whichever is active */
      let target = 0;
      const keyDir = (ASC.keys.right?1:0) - (ASC.keys.left?1:0);
      if(ASC.touchDir) target = ASC.touchDir * JMP_C.VXMAX;
      else if(ASC.tiltOn && ASC.gamma != null) target = Math.max(-JMP_C.VXMAX, Math.min(JMP_C.VXMAX, ASC.gamma * JMP_C.TILT_SENS));
      else target = keyDir * JMP_C.VXMAX;
      if(keyDir) target = keyDir * JMP_C.VXMAX; /* desktop keys always win */
      ASC.p.vx += (target - ASC.p.vx) * Math.min(1, dt * JMP_C.STEER);
      if(Math.abs(ASC.p.vx) > 30) ASC.p.facing = ASC.p.vx > 0 ? 1 : -1;

      ASC.acc += dt;
      while(ASC.acc >= JMP_C.STEP){
        ASC.acc -= JMP_C.STEP;
        const ev = jmpStep(ASC.p, ASC.plats, ASC.foes, JMP_C.STEP, t);
        if(ev.bounced){ ASC.anim.landT = 0.12; beep(ev.spring?280:170, ev.spring?720:340, ev.spring?0.16:0.09, 'sine', 0.05); }
        if(ev.broke) beep(150, 70, 0.1, 'sine', 0.05);
        if(ev.stomped){ beep(300, 560, 0.12, 'triangle', 0.06); ASC.quip = {text:'fly? denied.', t:1.1}; }
        if(ev.died){
          ASC.dead = true;
          ASC.quip = null;
          beep(220, 50, 0.35, 'sawtooth', 0.08);
          jmpSaveBest();
          break;
        }
      }
      /* score + camera only ever go up */
      const pts = Math.max(0, Math.floor(ASC.p.y/10));
      if(pts > ASC.score) ASC.score = pts;
      if(ASC.p.y > ASC.cam) ASC.cam += (ASC.p.y - ASC.cam) * Math.min(1, dt*7);
      jmpGenerateTo(ASC.cam + 2000);
      /* the fall that ends it */
      if(ASC.p.y < ASC.cam - JMP_C.DEATH_BELOW){
        ASC.dead = true;
        beep(220, 50, 0.35, 'sawtooth', 0.08);
        jmpSaveBest();
      }
    }
    if(ASC.anim.landT > 0) ASC.anim.landT -= dt;
    if(ASC.quip) ASC.quip.t -= dt;
    const ps = $('#ascpts'); if(ps) ps.textContent = ASC.score;
    const bs = $('#ascbest'); if(bs) bs.textContent = Math.max(ASC.best, ASC.score);
    const zn = $('#asczone'); const z = ascZoneFor(ASC.cam);
    if(zn && zn.textContent !== z.name) zn.textContent = z.name;
    jmpRender(ctx, canvas, t);
  }
  ASC.raf = requestAnimationFrame(tick);
}
function jmpSaveBest(){
  ASC.best = Math.max(ASC.best, ASC.score);
  clearTimeout(ASC.saveT);
  ASC.saveT = setTimeout(()=>store.set('lemons.jump', {best:ASC.best}), 200);
}
export function closeAscent(){
  if(!ASC.open) return;
  ASC.open = false;
  cancelAnimationFrame(ASC.raf);
  clearTimeout(ASC.saveT);
  jmpSaveBest();
  window.removeEventListener('keydown', ASC.onKeyDown);
  window.removeEventListener('keyup', ASC.onKeyUp);
  window.removeEventListener('resize', ASC.onResize);
  window.removeEventListener('deviceorientation', ASC.onTilt);
  offEsc(closeAscent);
  ASC.keys = {}; ASC.touchDir = 0; ASC.tiltOn = false; ASC.gamma = null;
  const el = $('#ascmodal'); if(el) el.remove();
  document.body.style.overflow = '';
}

