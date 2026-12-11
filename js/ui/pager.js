/* Swipeable panel pager (main tabs + detail sheets share it).
   Finger-tracked track, velocity flicks, rubber-band edges, height follows the active panel. */
const EASE = 'cubic-bezier(.22,1,.36,1)';

export function createPager({ stage, track, panels, keys, initial = 0, ignore = '', onChange, onNeighbor, indicator }){
  let index = Math.max(0, initial), width = Math.max(1, stage.clientWidth), trackX = -index * width;
  let tracking = false, horizontal = false, startX = 0, startY = 0, lastX = 0, lastT = 0, vx = 0, raf = 0, pending = 0, suppressUntil = 0;
  const ph = i => Math.max(1, Math.ceil(panels[i]?.scrollHeight || 1));
  const setTrack = (x, ms = 0) => { track.style.transition = ms ? `transform ${ms}ms ${EASE}` : 'none'; trackX = x; track.style.transform = `translate3d(${x}px,0,0)`; };
  const setHeight = (h, ms = 0) => { stage.style.transition = ms ? `height ${ms}ms ${EASE}` : 'none'; stage.style.height = `${Math.ceil(h)}px`; };
  const aria = i => panels.forEach((p, pi) => { p.classList.toggle('active', pi === i); p.setAttribute('aria-hidden', String(pi !== i)); p.inert = pi !== i; });

  function drag(dx){
    width = Math.max(1, stage.clientWidth);
    let a = dx;
    if((index === 0 && dx > 0) || (index === panels.length - 1 && dx < 0)) a = dx * .22;
    setTrack(-index * width + a);
    indicator?.(Math.max(0, Math.min(panels.length - 1, index - a / width)), true);
    const ni = index + (a < 0 ? 1 : -1);
    if(ni >= 0 && ni < panels.length){ const t = Math.min(1, Math.abs(a) / width); setHeight(ph(index) + (ph(ni) - ph(index)) * t); }
  }
  function settle(next, fromDrag){
    next = Math.max(0, Math.min(panels.length - 1, next));
    const changed = next !== index;
    index = next; aria(index); indicator?.(index, false);
    width = Math.max(1, stage.clientWidth);
    const dist = Math.abs(-index * width - trackX);
    const ms = fromDrag ? Math.max(150, Math.min(270, 150 + dist / width * 130)) : 260;
    setTrack(-index * width, ms); setHeight(ph(index), Math.min(ms, 230));
    setTimeout(() => setHeight(ph(index)), ms + 30);
    onChange?.(keys[index], index, changed);
  }
  const onStart = e => {
    if(e.touches.length !== 1 || (ignore && e.target.closest(ignore))) return;
    tracking = true; horizontal = false; startX = lastX = e.touches[0].clientX; startY = e.touches[0].clientY; lastT = performance.now(); vx = 0;
  };
  const onMove = e => {
    if(!tracking || e.touches.length !== 1) return;
    const x = e.touches[0].clientX, y = e.touches[0].clientY, dx = x - startX, dy = y - startY;
    if(!horizontal){
      if(Math.abs(dx) < 7 && Math.abs(dy) < 7) return;
      if(Math.abs(dy) > Math.abs(dx) * 1.05){ tracking = false; return; }
      horizontal = true; stage.classList.add('dragging');
      const ni = index + (dx < 0 ? 1 : -1);
      if(ni >= 0 && ni < panels.length) onNeighbor?.(keys[ni]);
    }
    e.preventDefault();
    const now = performance.now();
    vx = vx * .55 + ((x - lastX) / Math.max(1, now - lastT)) * .45; lastX = x; lastT = now; pending = dx;
    if(!raf) raf = requestAnimationFrame(() => { raf = 0; drag(pending); });
  };
  const onEnd = e => {
    if(!tracking && !horizontal) return;
    if(raf){ cancelAnimationFrame(raf); raf = 0; }   // a queued drag frame must never land after the settle
    const was = horizontal; tracking = horizontal = false; stage.classList.remove('dragging');
    if(!was){ indicator?.(index, false); return; }
    const dx = (e.changedTouches?.[0]?.clientX ?? lastX) - startX;
    if(Math.abs(dx) > 10) suppressUntil = performance.now() + 350;
    let next = index;
    if((Math.abs(dx) / width > .18 || Math.abs(vx) > .42) && Math.abs(dx) > 24) next = dx < 0 ? index + 1 : index - 1;
    settle(next, true);
  };
  const onCancel = () => { if(!tracking && !horizontal) return; if(raf){ cancelAnimationFrame(raf); raf = 0; } tracking = horizontal = false; stage.classList.remove('dragging'); settle(index, true); };
  const onClick = e => { if(performance.now() < suppressUntil){ e.preventDefault(); e.stopPropagation(); } };
  const onResize = () => { width = Math.max(1, stage.clientWidth); setTrack(-index * width); setHeight(ph(index)); };

  stage.addEventListener('click', onClick, true);
  stage.addEventListener('touchstart', onStart, { passive: true });
  stage.addEventListener('touchmove', onMove, { passive: false });
  stage.addEventListener('touchend', onEnd, { passive: true });
  stage.addEventListener('touchcancel', onCancel, { passive: true });
  window.addEventListener('resize', onResize, { passive: true });
  const ro = new ResizeObserver(() => { if(!horizontal) setHeight(ph(index)); });
  panels.forEach(p => ro.observe(p));
  aria(index); indicator?.(index, false); setTrack(-index * width);
  requestAnimationFrame(onResize);

  return {
    get index(){ return index; },
    go(key){ const i = keys.indexOf(key); if(i >= 0) settle(i, false); },
    refresh: onResize,
    destroy(){
      if(raf) cancelAnimationFrame(raf); ro.disconnect();
      stage.removeEventListener('click', onClick, true); stage.removeEventListener('touchstart', onStart);
      stage.removeEventListener('touchmove', onMove); stage.removeEventListener('touchend', onEnd);
      stage.removeEventListener('touchcancel', onCancel); window.removeEventListener('resize', onResize);
    }
  };
}
