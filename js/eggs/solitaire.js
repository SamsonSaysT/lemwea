import { $ } from '../util.js';
import { onEsc, offEsc, closeSky } from './shared.js';

/* =====================================================================
   SECRET DOOR #5: LEMON SOLITAIRE (click "Tomorrow" in the Lemonrise screen)
   Standard Klondike rules, reskinned as four lemon-orchard suits.
   Two "warm" suits (Zest, Rind) and two "cool" suits (Leaf, Seed) stand in
   for red/black so classic alternating-color tableau rules still apply.
   ===================================================================== */
const SOL_SUITS = [
  {id:'zest', warm:true,  glyph:'\u25CF', name:'Zest'},   // filled dot
  {id:'rind', warm:true,  glyph:'\u25C6', name:'Rind'},   // diamond
  {id:'leaf', warm:false, glyph:'\u2663', name:'Leaf'},   // clover-ish
  {id:'seed', warm:false, glyph:'\u2660', name:'Seed'}    // seed/spade-ish
];
const SOL_RANKS = ['A','2','3','4','5','6','7','8','9','10','J','Q','K'];
const SOL = { tab:[], stock:[], waste:[], found:{zest:[],rind:[],leaf:[],seed:[]}, sel:null, open:false, moves:0, t0:0, timer:null };

function solNewDeck(){
  const deck = [];
  SOL_SUITS.forEach(s => SOL_RANKS.forEach((r,i)=> deck.push({suit:s.id, rank:r, val:i+1, warm:s.warm, up:false})));
  for(let i=deck.length-1; i>0; i--){ const j = Math.floor(Math.random()*(i+1)); [deck[i],deck[j]] = [deck[j],deck[i]]; }
  return deck;
}
function solDeal(){
  const deck = solNewDeck();
  const tab = [[],[],[],[],[],[],[]];
  for(let col=0; col<7; col++){
    for(let row=0; row<=col; row++){
      const c = deck.pop();
      c.up = (row===col);
      tab[col].push(c);
    }
  }
  Object.assign(SOL, { tab, stock:deck, waste:[], found:{zest:[],rind:[],leaf:[],seed:[]}, sel:null, moves:0, t0:Date.now() });
}
function solColor(c){ return c.warm; } // true = warm family, false = cool family
function solCanStackTableau(card, onto){
  if(!onto) return card.val === 13; // empty column only takes a King
  return onto.up && onto.val === card.val+1 && onto.warm !== card.warm;
}
function solCanStackFoundation(card, pileArr, suitId){
  if(card.suit !== suitId) return false;
  const top = pileArr[pileArr.length-1];
  return top ? card.val === top.val+1 : card.val === 1;
}
function solWon(){ return SOL_SUITS.every(s => SOL.found[s.id].length === 13); }
function solAutoFoundationTarget(card){
  const s = SOL_SUITS.find(s=>s.id===card.suit);
  return solCanStackFoundation(card, SOL.found[s.id], s.id) ? s.id : null;
}

function solSuitIcon(id, size){
  const S = `viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true"`;
  if(id==='zest') return `<svg ${S}><circle cx="12" cy="12" r="9" fill="currentColor"/><circle cx="12" cy="12" r="5.6" fill="var(--pith)"/><path d="M12 7.2v9.6M7.2 12h9.6M8.8 8.8l6.4 6.4M15.2 8.8l-6.4 6.4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>`;
  if(id==='rind') return `<svg ${S}><path d="M3.4 12c0-.9.6-1.7 1.5-2C6.2 7.6 8.8 6 12 6s5.8 1.6 7.1 4c.9.3 1.5 1.1 1.5 2s-.6 1.7-1.5 2c-1.3 2.4-3.9 4-7.1 4s-5.8-1.6-7.1-4c-.9-.3-1.5-1.1-1.5-2Z" fill="currentColor"/><path d="M13.4 6.3c-.3-1.7 1-2.8 2.8-2.6.1 1.6-1.1 2.7-2.8 2.6Z" fill="currentColor"/></svg>`;
  if(id==='leaf') return `<svg ${S}><path d="M4.5 19.5C4.5 10.5 10.5 4.5 19.5 4.5c0 9-6 15-15 15Z" fill="currentColor"/><path d="M7 17c3-3.6 6.4-7 10-10" stroke="var(--pith)" stroke-width="1.5" stroke-linecap="round" fill="none"/></svg>`;
  return `<svg ${S}><path d="M12 3.5c3.6 3.4 5.5 6.6 5.5 9.9a5.5 5.5 0 0 1-11 0c0-3.3 1.9-6.5 5.5-9.9Z" fill="currentColor"/><path d="M12 8v8" stroke="var(--pith)" stroke-width="1.4" stroke-linecap="round"/></svg>`;
}
function solCardFace(c){
  const tone = c.warm ? 'warm' : 'cool';
  return `<div class="solcard ${tone}">
    <span class="solcorner"><b>${c.rank}</b>${solSuitIcon(c.suit, 10)}</span>
    <span class="solbig">${solSuitIcon(c.suit, 24)}</span>
  </div>`;
}
function solCardBack(){
  return `<div class="solcard solback">
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <circle cx="12" cy="12" r="9.5" fill="var(--zest)" stroke="var(--ink)" stroke-width="1.4"/>
      <circle cx="12" cy="12" r="5.8" fill="var(--pith)"/>
      <path d="M12 7v10M7 12h10M8.6 8.6l6.8 6.8M15.4 8.6l-6.8 6.8" stroke="var(--zest)" stroke-width="1.5" stroke-linecap="round"/>
    </svg>
  </div>`;
}
/* ---- undo: cheap full-state snapshots ---- */
function solSnapshot(){
  SOL.undo = SOL.undo || [];
  SOL.undo.push(JSON.stringify({tab:SOL.tab, stock:SOL.stock, waste:SOL.waste, found:SOL.found, moves:SOL.moves}));
  if(SOL.undo.length > 60) SOL.undo.shift();
}
function solUndo(){
  if(!SOL.undo || !SOL.undo.length) { solMsg('Nothing to unsqueeze.'); return; }
  const snap = JSON.parse(SOL.undo.pop());
  Object.assign(SOL, {tab:snap.tab, stock:snap.stock, waste:snap.waste, found:snap.found, moves:snap.moves, sel:null});
  solRender(); solMsg('Rewound one move.');
}

export function openSolitaire(){
  closeSky();
  SOL.open = true;
  solDeal();
  const el = document.createElement('div');
  el.id = 'solmodal'; el.className = 'gamemodal';
  el.setAttribute('role','dialog'); el.setAttribute('aria-label','Lemon Solitaire');
  el.innerHTML = `
    <button class="modalclose" id="solcloseX" aria-label="Close">&times;</button>
    <div class="solwrap">
      <div class="mshead">
        <span class="mstitle">LEMON SOLITAIRE<span class="dot">.</span></span>
        <span style="flex:1"></span>
        <button class="linkish" id="solundo">undo</button>
        <button class="linkish" id="solnew">new deal</button>
      </div>
      <div class="msbar">
        <span class="msstat"><b id="solmoves">0</b> moves</span>
        <span class="mssub" id="solmsgtop"></span>
        <span class="msstat"><b id="soltime">0:00</b></span>
      </div>
      <div class="soltop">
        <div class="solpile" id="solstock"></div>
        <div class="solpile" id="solwaste"></div>
        <div style="flex:1"></div>
        <div class="solfound" id="solfound"></div>
      </div>
      <div class="soltableau" id="soltableau"></div>
      <p class="mshint" id="solmsg">Tap a card to lift it, tap where it lands. Tap the stock to draw.</p>
    </div>`;
  document.body.appendChild(el);
  document.body.style.overflow = 'hidden';
  $('#solcloseX').addEventListener('click', closeSolitaire);
  $('#solnew').addEventListener('click', ()=>{ SOL.undo = []; solDeal(); solStartTimer(); solRender(); });
  $('#solundo').addEventListener('click', solUndo);
  solStartTimer();
  el.addEventListener('click', e=>{ if(e.target === el) closeSolitaire(); });
  onEsc(closeSolitaire);
  $('#solstock').addEventListener('click', solDrawStock);
  solRender();
}
function solStartTimer(){
  clearInterval(SOL.tInt);
  SOL.tInt = setInterval(()=>{
    const el = $('#soltime'); if(!el) return;
    const sec = Math.floor((Date.now()-SOL.t0)/1000);
    el.textContent = Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0');
  }, 1000);
}
export function closeSolitaire(){
  if(!SOL.open) return;
  SOL.open = false;
  clearInterval(SOL.tInt);
  SOL.tInt = null;
  offEsc(closeSolitaire);
  const el = $('#solmodal'); if(el) el.remove();
  document.body.style.overflow = '';
}
function solDrawStock(){
  if(!SOL.stock.length && !SOL.waste.length) return;
  solSnapshot();
  if(!SOL.stock.length){
    SOL.stock = SOL.waste.reverse().map(c=>({...c, up:false}));
    SOL.waste = [];
  }else{
    const c = SOL.stock.pop(); c.up = true; SOL.waste.push(c);
  }
  SOL.sel = null;
  solRender();
}
function solSelect(src){
  if(SOL.sel && SOL.sel.src.col===src.col && SOL.sel.src.pile===src.pile){ SOL.sel = null; solRender(); return; }
  SOL.sel = {src};
  solRender();
}
function solMsg(t){ const m = $('#solmsg'); if(m) m.textContent = t; }
function solTryMoveTo(destCol){
  if(!SOL.sel) return;
  const {src} = SOL.sel;
  let cards;
  if(src.pile === 'waste') cards = [SOL.waste[SOL.waste.length-1]];
  else if(src.pile === 'found') cards = [SOL.found[src.suit][SOL.found[src.suit].length-1]];
  else cards = SOL.tab[src.col].slice(src.idx);
  if(!cards.length || !cards[0]) return;
  const lead = cards[0];
  const destTop = SOL.tab[destCol][SOL.tab[destCol].length-1];
  if(!solCanStackTableau(lead, destTop)){ solMsg('That one won\u2019t sit there.'); SOL.sel=null; solRender(); return; }
  solSnapshot();
  if(src.pile==='waste') SOL.waste.pop();
  else if(src.pile==='found') SOL.found[src.suit].pop();
  else SOL.tab[src.col].splice(src.idx);
  SOL.tab[destCol].push(...cards);
  const remain = src.pile==='tab' ? SOL.tab[src.col] : null;
  if(remain && remain.length) remain[remain.length-1].up = true;
  SOL.sel = null; SOL.moves++;
  solMsg('Nice.'); solRender();
}
function solTryMoveToFoundation(suitId){
  if(!SOL.sel) return;
  const {src} = SOL.sel;
  let card;
  if(src.pile==='waste') card = SOL.waste[SOL.waste.length-1];
  else card = SOL.tab[src.col]?.[SOL.tab[src.col].length-1];
  if(!card || !solCanStackFoundation(card, SOL.found[suitId], suitId)){ solMsg('Not the right lemon for that pile.'); SOL.sel=null; solRender(); return; }
  solSnapshot();
  if(src.pile==='waste') SOL.waste.pop(); else { SOL.tab[src.col].pop(); const t=SOL.tab[src.col]; if(t.length) t[t.length-1].up=true; }
  SOL.found[suitId].push(card);
  SOL.sel = null; SOL.moves++;
  solRender();
  if(solWon()) setTimeout(solWinNow, 50);
}
function solClickTableauCard(col, idx){
  const card = SOL.tab[col][idx];
  if(!card.up){
    if(idx === SOL.tab[col].length-1){ card.up = true; solRender(); }
    return;
  }
  if(SOL.sel){
    if(SOL.sel.src.pile==='tab' && SOL.sel.src.col===col){ SOL.sel=null; solRender(); return; }
    solTryMoveTo(col); return;
  }
  /* double-tap-like convenience: tapping the very top card of a column tries the foundation first */
  if(idx === SOL.tab[col].length-1){
    const target = solAutoFoundationTarget(card);
    if(target){ solSnapshot(); SOL.found[target].push(card); SOL.tab[col].pop(); const t=SOL.tab[col]; if(t.length) t[t.length-1].up=true; SOL.moves++; solRender();
      if(solWon()) setTimeout(solWinNow, 50); return; }
  }
  solSelect({pile:'tab', col, idx});
}
function solClickWaste(){
  if(!SOL.waste.length) return;
  if(SOL.sel && SOL.sel.src.pile==='waste'){ SOL.sel=null; solRender(); return; }
  if(!SOL.sel){
    const card = SOL.waste[SOL.waste.length-1];
    const target = solAutoFoundationTarget(card);
    if(target){
      solSnapshot();
      SOL.found[target].push(SOL.waste.pop());
      SOL.moves++; solRender();
      if(solWon()) solWinNow();
      return;
    }
  }
  solSelect({pile:'waste'});
}
function solWinNow(){
  clearInterval(SOL.tInt);
  const sec = Math.floor((Date.now()-SOL.t0)/1000);
  solMsg(`Full grove in ${Math.floor(sec/60)}:${String(sec%60).padStart(2,'0')} \u00b7 ${SOL.moves} moves. Every lemon home. \uD83C\uDF4B`);
}
function solClickFoundation(suitId){
  if(SOL.sel){ solTryMoveToFoundation(suitId); return; }
  const pile = SOL.found[suitId];
  if(pile.length) solSelect({pile:'found', suit:suitId});
}
function solRender(){
  const stockEl = $('#solstock'), wasteEl = $('#solwaste'), foundEl = $('#solfound'), tabEl = $('#soltableau');
  if(!stockEl) return;
  const mv = $('#solmoves'); if(mv) mv.textContent = SOL.moves;
  stockEl.innerHTML = SOL.stock.length ? solCardBack() : `<div class="solcard solempty">&#8635;</div>`;
  wasteEl.innerHTML = SOL.waste.length ? solCardFace(SOL.waste[SOL.waste.length-1]) : `<div class="solcard solempty"></div>`;
  wasteEl.classList.toggle('sel', !!(SOL.sel && SOL.sel.src.pile==='waste'));
  wasteEl.onclick = solClickWaste;
  foundEl.innerHTML = SOL_SUITS.map(s=>{
    const pile = SOL.found[s.id], top = pile[pile.length-1];
    const sel = SOL.sel && SOL.sel.src.pile==='found' && SOL.sel.src.suit===s.id;
    return `<div class="solfoundslot${sel?' sel':''}" data-suit="${s.id}">${top ? solCardFace(top) : `<div class="solcard solempty">${s.glyph}</div>`}</div>`;
  }).join('');
  foundEl.querySelectorAll('[data-suit]').forEach(elx=>elx.addEventListener('click', ()=>solClickFoundation(elx.dataset.suit)));
  tabEl.innerHTML = SOL.tab.map((col,ci)=>{
    const sel = SOL.sel && SOL.sel.src.pile==='tab' && SOL.sel.src.col===ci;
    return `<div class="solcol" data-col="${ci}">${col.map((c,ri)=>{
      const lifted = sel && ri >= SOL.sel.src.idx;
      return `<div class="solslot${lifted?' lifted':''}" style="--i:${ri}" data-idx="${ri}">${c.up ? solCardFace(c) : solCardBack()}</div>`;
    }).join('') || '<div class="solslot solemptycol" data-idx="0"></div>'}</div>`;
  }).join('');
  tabEl.querySelectorAll('.solcol').forEach(colEl=>{
    const ci = +colEl.dataset.col;
    colEl.addEventListener('click', e=>{
      const slot = e.target.closest('.solslot');
      const idx = slot ? +slot.dataset.idx : SOL.tab[ci].length-1;
      if(SOL.tab[ci].length && slot && idx < SOL.tab[ci].length) solClickTableauCard(ci, idx);
      else solTryMoveTo(ci);
    });
  });
}

