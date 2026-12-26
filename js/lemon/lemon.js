/* The lemon: the original flat drawing (the same one the intro cuts in half), with the current
   weather happening around it (weather.js). All of it is one inline SVG; CSS does the moving. */
import { reducedMotion } from '../util.js';
import { BOX, lemonWeather } from './weather.js';

const JUICE = [[-64, -70], [-34, -96], [4, -104], [40, -92], [70, -64]];
const PEEL = 'M200 60C280 60 354 110 376 170 390 178 398 192 398 200s-8 22-22 30C354 290 280 340 200 340S46 290 24 230C10 222 2 208 2 200s8-22 22-30C46 110 120 60 200 60Z';

/* weather: { code, night, tempC, windKmh }, or nothing for just the lemon */
export function lemonArt(weather = null, cls = ''){
  const w = lemonWeather(weather), k = BOX.k;
  return `<div class="herolemon ${cls}"><svg class="lemonart ${w.cls}" viewBox="0 ${w.lift} 360 242" aria-hidden="true">
    ${w.back}
    <g class="lw-lemon"><g class="lw-squish"><g transform="translate(${BOX.cx - 200 * k} ${BOX.cy - 200 * k}) scale(${k})">
      ${w.under}
      <path class="lw-peel" d="${PEEL}"/>
      <path class="lw-shine" d="M68 172C89 138 120 116 157 106"/>
      ${w.on}
      <g transform="translate(160 60) rotate(-42)"><g class="lw-leaf"><path d="M0 0Q26-27 80 0 26 27 0 0Z"/></g></g>
    </g></g></g>
    ${w.front}
    <g class="lw-juice" transform="translate(${BOX.cx} ${BOX.cy - 40})">${JUICE.map(() => '<circle r="4.5"/>').join('')}</g>
  </svg><button class="lemongrab" type="button" aria-label="Squeeze the lemon"></button></div>`;
}

/* A source's emblem in the lemon's place (js/wx/sourceinfo.js draws them). It keeps the lemon's
   outline, so rain still lands on it, snow still caps it and lightning still makes it jump. */
export function emblemArt(weather, emblem, cls = ''){
  const w = lemonWeather(weather), k = BOX.k;
  return `<div class="herolemon emblem ${cls}"><svg class="lemonart ${w.cls}" viewBox="0 ${w.lift} 360 242" aria-hidden="true">
    ${w.back}
    <g class="lw-lemon"><g class="lw-squish"><g transform="translate(${BOX.cx - 200 * k} ${BOX.cy - 200 * k}) scale(${k})">
      ${w.under}
      <path class="lw-peel" d="${PEEL}"/>
      <g class="em" transform="translate(82 84) scale(2.36)">${emblem}</g>
      ${w.on}
    </g></g></g>
    ${w.front}
  </svg></div>`;
}

/* tap to squeeze; and nothing animates while it's off screen */
export function wireLemon(root){
  const el = root?.querySelector('.herolemon');
  if(!el) return;
  el.querySelector('.lemongrab').addEventListener('click', () => squeeze(el));
  if('IntersectionObserver' in window) new IntersectionObserver(es => el.classList.toggle('offscreen', !es[es.length - 1].isIntersecting)).observe(el);
}
function squeeze(el){
  if(reducedMotion() || !el.animate) return;
  el.querySelector('.lw-squish').animate([{ transform: 'none' }, { transform: 'scale(1.1,.84)', offset: .22 }, { transform: 'scale(.95,1.07)', offset: .5 }, { transform: 'scale(1.02,.98)', offset: .76 }, { transform: 'none' }], { duration: 520, easing: 'ease-out' });
  el.querySelectorAll('.lw-juice circle').forEach((c, i) => {
    const [x, y] = JUICE[i];
    c.animate([{ transform: 'translate(0,0) scale(.4)', opacity: 1 }, { transform: `translate(${x * .75}px,${y * .8}px) scale(1)`, opacity: 1, offset: .45, easing: 'ease-in' }, { transform: `translate(${x * 1.15}px,${y * .2}px) scale(.7)`, opacity: 0 }], { duration: 620 + i % 2 * 90, easing: 'cubic-bezier(.2,.7,.4,1)' });
  });
}
