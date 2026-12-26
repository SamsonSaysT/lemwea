/* Bottom sheet (phone) / floating panel (desktop). Spring in, drag the grip down to dismiss. */
import { ico } from './icons.js';
import { esc } from '../util.js';
import { backOpen, backClosed } from './back.js';

let open = null;
export function closeSheet(){ open?.close(); }

export function openSheet({ title, body, className = '', onMount, onClose }){
  open?.close(true);
  const wrap = document.createElement('div');
  wrap.className = `sheetwrap ${className}`;
  wrap.innerHTML = `<div class="sheetback"></div>
    <section class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="sheetgrip" aria-hidden="true"></div>
      <header class="sheethead"><h2>${esc(title)}</h2><button class="iconbtn sheetx" aria-label="Close">${ico.close}</button></header>
      <div class="sheetbody">${body}</div>
    </section>`;
  document.body.appendChild(wrap);
  const sheet = wrap.querySelector('.sheet'), prevFocus = document.activeElement;
  document.documentElement.classList.add('sheetopen');
  requestAnimationFrame(() => wrap.classList.add('in'));

  let closed = false;
  const close = (instant = false) => {
    if(closed) return; closed = true;
    document.removeEventListener('keydown', onKey);
    document.documentElement.classList.remove('sheetopen');
    if(open === api) open = null;
    backClosed(viaBack);
    onClose?.();
    if(instant){ wrap.remove(); return; }
    wrap.classList.remove('in'); wrap.classList.add('out');
    sheet.style.transform = '';
    setTimeout(() => wrap.remove(), 280);
    prevFocus?.focus?.({ preventScroll: true });
  };
  const viaBack = () => close();
  const onKey = e => { if(e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  wrap.querySelector('.sheetback').addEventListener('click', () => close());
  wrap.querySelector('.sheetx').addEventListener('click', () => close());

  /* drag-to-dismiss from the grip/header */
  let y0 = null, dy = 0;
  const grip = wrap.querySelector('.sheethead'), g2 = wrap.querySelector('.sheetgrip');
  const down = e => { if(e.target.closest('button') || matchMedia('(min-width:720px)').matches) return; y0 = e.clientY; dy = 0; sheet.style.transition = 'none'; e.currentTarget.setPointerCapture(e.pointerId); };
  const move = e => { if(y0 == null) return; dy = Math.max(0, e.clientY - y0); sheet.style.transform = `translateY(${dy}px)`; };
  const up = () => { if(y0 == null) return; y0 = null; sheet.style.transition = ''; if(dy > 90) close(); else sheet.style.transform = ''; };
  [grip, g2].forEach(h => { h.addEventListener('pointerdown', down); h.addEventListener('pointermove', move); h.addEventListener('pointerup', up); h.addEventListener('pointercancel', up); });

  const api = { el: wrap, body: wrap.querySelector('.sheetbody'), close };
  open = api;
  backOpen(viaBack);
  onMount?.(api);
  return api;
}
