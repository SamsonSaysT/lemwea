/* Secret doors. Each game is its own module and only downloads when its door is opened.
   moon → (its % → LEMONSWEEPER, Next new → SOUR ASCENT, Next full → CITRUS MX)
   sunrise/sunset → LEMONRISE (Lemonset time → LEMONCRAFT, Tomorrow → LEMON SOLITAIRE) */
const doors = [
  ['#moonpeek', () => import('./sky.js').then(m => m.openMoonScreen())],
  ['#moonpct', () => import('./sky.js').then(m => m.openLemonsweeper())],
  ['.sunpeek', () => import('./sky.js').then(m => m.openSunScreen())],
  ['#sunsetsecret', () => import('./craft.js').then(m => m.openLemoncraft())],
  ['#tomorrowsecret', () => import('./solitaire.js').then(m => m.openSolitaire())],
  ['#nextnewsecret', () => import('./ascent.js').then(m => m.openAscent())],
  ['#nextfullsecret', () => import('./bmx.js').then(m => m.openBmx())]
];
export function wireEggs(){
  document.addEventListener('click', e => {
    for(const [sel, open] of doors){
      if(e.target.closest(sel)){ open().catch(err => console.warn('secret door stuck:', err)); return; }
    }
  });
}
