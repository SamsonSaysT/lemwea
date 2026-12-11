/* The opening cut. 3D when the lemon is ready in time, the flat SVG version otherwise.
   Once per session; never with reduced motion. */
import { reducedMotion } from '../util.js';
import { playIntro, skipIntro } from './lemon.js';

export function runIntro(){
  const el = document.getElementById('intro');
  if(!el) return Promise.resolve();
  let seen = false;
  try{ seen = sessionStorage.getItem('lemons.intro') === '1'; sessionStorage.setItem('lemons.intro', '1'); }catch(e){}
  if(reducedMotion() || seen){ el.remove(); return Promise.resolve(); }

  return new Promise(resolve => {
    let finished = false, flatTimers = [];
    const done = () => { if(finished) return; finished = true; flatTimers.forEach(clearTimeout); setTimeout(() => { el.remove(); resolve(); }, 300); };
    el.addEventListener('click', () => { if(el.classList.contains('is3d')) skipIntro(); else flatFinish(); });

    /* flat fallback — the original SVG lemon */
    function flat(){
      el.classList.add('isflat');
      flatTimers = [setTimeout(() => el.classList.add('cut'), 650), setTimeout(() => el.classList.add('open'), 1000), setTimeout(flatFinish, 1850)];
    }
    function flatFinish(){ flatTimers.forEach(clearTimeout); el.classList.add('open', 'done'); done(); }

    const deadline = Math.max(120, 750 - performance.now());
    playIntro(el, { deadline }).then(ok => { if(ok) done(); else flat(); }).catch(flat);
  });
}
