/* Shared bits for the secret doors: one Escape handler (the phone's back button closes a door
   the same way), closing the sky modal, tiny synth beeps. */
import { backOpen, backClosed } from '../ui/back.js';
const escStack = [];
document.addEventListener('keydown', e => {
  if(e.key !== 'Escape' || !escStack.length) return;
  escStack[escStack.length - 1]();
});
const drop = fn => { const i = escStack.indexOf(fn); if(i >= 0) escStack.splice(i, 1); return i >= 0; };
export const onEsc = fn => { drop(fn); escStack.push(fn); backOpen(fn); };
export const offEsc = fn => { if(drop(fn)) backClosed(fn); };

let skyCloser = null;
export const setSkyCloser = fn => { skyCloser = fn; };
export const closeSky = () => skyCloser?.();

/* sharp canvases: back the bitmap at devicePixelRatio, draw in CSS pixels */
export function fitCanvas(canvas, ctx){
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  canvas.width = Math.round(innerWidth * dpr); canvas.height = Math.round(innerHeight * dpr);
  canvas.cssW = innerWidth; canvas.cssH = innerHeight; canvas.dpr = dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

let actx;
function audio(){
  if(actx === undefined){ try{ actx = new (window.AudioContext || window.webkitAudioContext)(); }catch(e){ actx = null; } }
  return actx;
}
export function beep(f0, f1, dur, type = 'square', gain = .05){
  const a = audio(); if(!a) return;
  try{
    const o = a.createOscillator(), g = a.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, a.currentTime);
    o.frequency.exponentialRampToValueAtTime(Math.max(f1, 1), a.currentTime + dur);
    g.gain.setValueAtTime(gain, a.currentTime);
    g.gain.exponentialRampToValueAtTime(.0001, a.currentTime + dur);
    o.connect(g).connect(a.destination);
    o.start(); o.stop(a.currentTime + dur + .02);
  }catch(e){}
}
