/* Daily tab: the reliable 10 days, then “Further out” — weekly pattern signals only,
   because day-by-day numbers past ~10 days are mostly noise. */
import { esc, clamp } from '../util.js';
import { state, noonOf, todayKey } from '../state.js';
import { consensusDaily, consensusCurrent } from '../wx/blend.js';
import { iconFor, codeLabel } from '../wx/codes.js';
import { T, degDelta } from './format.js';
import { openDailyDetail } from './detail.js';

const wd = ds => noonOf(ds).toLocaleDateString('en-US', { weekday: 'short' });
const md = ds => noonOf(ds).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const uncC = d => d.leadDay >= 5 || d.confidence !== 'high' ? clamp((d.spreadC ?? 3) / 2, .8, 4.5) * (d.confidence === 'low' ? 1.2 : 1) : 0;

function tenDay(days){
  const today = todayKey(), nowC = consensusCurrent().tempC;
  let min = Infinity, max = -Infinity;
  for(const d of days){ const u = uncC(d); if(d.loC != null) min = Math.min(min, d.loC - u); if(d.hiC != null) max = Math.max(max, d.hiC + u); }
  if(nowC != null){ min = Math.min(min, nowC); max = Math.max(max, nowC); }
  const pct = c => ((c - min) / Math.max(1, max - min) * 100).toFixed(2);
  return days.map((d, i) => {
    const u = uncC(d), lo = d.loC ?? d.hiC, hi = d.hiC ?? d.loC, isToday = d.date === today;
    const divider = i === 5 ? `<div class="daydivider"><span>Less certain from here</span></div>` : '';
    return `${divider}<button class="dayrow${isToday ? ' today' : ''}${d.confidence === 'low' ? ' lowconf' : ''}" data-date="${d.date}" aria-label="${esc(isToday ? 'Today' : noonOf(d.date).toDateString())}: ${esc(codeLabel(d.code))}, high ${T(d.hiC)}, low ${T(d.loC)}">
      <span class="dname">${isToday ? 'Today' : esc(wd(d.date))}<small>${esc(md(d.date))}</small></span>
      <span class="dicon">${iconFor(d.code, 30)}</span>
      <span class="dpop">${d.precip != null && d.precip >= 20 ? `${Math.round(d.precip)}%` : ''}</span>
      <span class="dlo">${T(d.loC)}°</span>
      <span class="drange" aria-hidden="true">
        ${u ? `<i class="unc" style="left:${pct(lo - u)}%;right:${(100 - pct(hi + u)).toFixed(2)}%"></i>` : ''}
        <i class="bar" style="left:${pct(lo)}%;right:${(100 - pct(hi)).toFixed(2)}%"></i>
        ${isToday && nowC != null ? `<i class="nowdot" style="left:${pct(nowC)}%"></i>` : ''}
      </span>
      <span class="dhi">${T(d.hiC)}°</span>
    </button>`;
  }).join('');
}

function tempWords(a){
  const m = Math.abs(a);
  if(m < .75) return ['Near normal', 'near'];
  const dir = a > 0 ? 'warm' : 'cool';
  if(m < 2) return [a > 0 ? 'A bit warmer' : 'A bit cooler', dir];
  if(m < 4) return [a > 0 ? 'Warmer than usual' : 'Cooler than usual', dir];
  return [a > 0 ? 'Much warmer' : 'Much colder', dir];
}
const precipWords = p => p == null ? '' : p >= .5 ? 'Wetter' : p <= -.5 ? 'Drier' : 'Typical rain';

function further(lastDate){
  /* weeks that reach past the end of the 10-day list */
  const weeks = (state.outlook?.weeks || []).filter(w => noonOf(w.date).getTime() + 6 * 864e5 > noonOf(lastDate).getTime()).slice(0, 4);
  if(!weeks.length) return '';
  const span = w => { const a = noonOf(w.date), b = new Date(a.getTime() + 6 * 864e5); const sameMonth = a.getMonth() === b.getMonth();
    return `${a.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} – ${sameMonth ? b.getDate() : b.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`; };
  return `<section class="further">
    <div class="viewhead"><div><h2>Further out</h2><p>The pattern, not the play-by-play.</p></div></div>
    <ul class="weeks">${weeks.map(w => {
      const a = w.tempAnomC, [words, cls] = a != null ? tempWords(a) : ['—', 'near'];
      const delta = a != null && Math.abs(a) >= .75 ? `${a > 0 ? '+' : '−'}${Math.round(Math.abs(degDelta(a)))}°` : '';
      const pos = a != null ? clamp(50 + a / 6 * 50, 4, 96) : 50;
      return `<li class="week ${cls}">
        <span class="wtext"><span class="wdates">${esc(span(w))}</span>
          <span class="wline"><span class="wtemp">${esc(words)}${delta ? ` <b>${delta}</b>` : ''}</span>${w.precipAnom != null ? `<span class="wprecip">${esc(precipWords(w.precipAnom))}</span>` : ''}</span></span>
        <span class="wmeter" aria-hidden="true"><i style="left:${pos}%"></i></span>
      </li>`;
    }).join('')}</ul>
    <p class="note">From ECMWF’s 46-day ensemble: each week compared with what’s normal for this spot and time of year. Good for “should I expect a cold snap,” useless for “will it rain Saturday the 27th.”</p>
  </section>`;
}

export function renderDaily(root){
  const days = consensusDaily();
  if(!days.length){ root.innerHTML = `<div class="msg"><h2>No daily data came back.</h2></div>`; return; }
  root.innerHTML = `<div class="viewhead"><div><h2>10-day forecast</h2><p>Tap a day for the details and its history.</p></div></div>
    <div class="daylist">${tenDay(days)}</div>
    <p class="note daynote">Faint bars show how much the models disagree. Days 1–5 lean on local guidance${state.dailyGuidance?.nbm ? ' (NWS + NOAA’s blend)' : ''}; days 6–10 lean on ensemble means.</p>
    ${further(days[days.length - 1].date)}`;
  root.onclick = e => { const b = e.target.closest('[data-date]'); if(b) openDailyDetail(b.dataset.date); };
}
