/* The opening cut: the flat lemon drops in, gets sliced and opens onto the page.
   Once per session; never with reduced motion. Tap to skip. */
import { reducedMotion } from '../util.js';

export function runIntro(){
  const el = document.getElementById('intro');
  if(!el) return;
  let seen = false;
  try{ seen = sessionStorage.getItem('lemons.intro') === '1'; sessionStorage.setItem('lemons.intro', '1'); }catch(e){}
  if(reducedMotion() || seen){ el.remove(); return; }

  let finished = false;
  const finish = () => {
    if(finished) return;
    finished = true; timers.forEach(clearTimeout);
    el.classList.add('open', 'done');
    setTimeout(() => el.remove(), 300);
  };
  const timers = [setTimeout(() => el.classList.add('cut'), 650), setTimeout(() => el.classList.add('open'), 1000), setTimeout(finish, 1850)];
  el.addEventListener('click', finish);
}
