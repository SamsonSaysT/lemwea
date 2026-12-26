/* Android's back button (and a browser's Back, and the iPhone edge swipe) closes whatever is
   open instead of leaving the site.

   One spare history entry is kept while anything is open. Back uses it up and the top pop-up
   closes; if more are still open, another entry is laid down. A pop-up that closes some other
   way (its X, Escape, a tap outside) hands the spare entry back, so the next Back isn't a dud. */
const open = [];                         // closers, top last
let armed = false, unwinding = false, timer = 0;

function arm(){
  if(armed || unwinding) return;
  try{ history.pushState({ lemonsPop: true }, ''); armed = true; }catch(e){}
}

/* something opened: `close` runs if the user backs out of it */
export function backOpen(close){
  clearTimeout(timer);
  const i = open.indexOf(close);
  if(i >= 0) open.splice(i, 1);
  open.push(close);
  arm();
}
/* it closed some other way */
export function backClosed(close){
  const i = open.indexOf(close);
  if(i < 0) return;
  open.splice(i, 1);
  if(open.length || !armed) return;
  /* wait a beat: one pop-up often closes just as the next opens, and they can share the entry */
  clearTimeout(timer);
  timer = setTimeout(() => { if(!open.length && armed){ armed = false; unwinding = true; history.back(); } }, 80);
}

addEventListener('popstate', () => {
  if(unwinding){ unwinding = false; if(open.length) arm(); return; }   // our own tidy-up, not the user
  if(!armed) return;
  armed = false;
  const close = open.pop();
  if(close){ try{ close(); }catch(e){} }
  if(open.length) arm();
});
