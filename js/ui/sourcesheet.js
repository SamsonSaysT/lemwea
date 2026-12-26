/* One source on its own: tap a name under Second opinions.
   Its emblem gets the weather that source is calling for, then its own numbers, its own hours
   and days, and a few lines on who it is and how much its vote counts here. */
import { $, esc } from '../util.js';
import { state, localDateHour, todayKey, noonOf } from '../state.js';
import { consensusCurrent } from '../wx/blend.js';
import { iconFor, codeLabel } from '../wx/codes.js';
import { T, W, windUnit, degDelta, hourLabel } from './format.js';
import { solarPosition } from './sky.js';
import { openSheet } from './sheet.js';
import { emblemArt } from '../lemon/lemon.js';
import { sourceInfo } from '../wx/sourceinfo.js';

const HOURS = 24, DAYS = 10;
const isNight = h => { const d = state.detail?.hourly?.get(h); if(d?.isDay != null) return !d.isDay; const hr = localDateHour(h).hour; return hr < 7 || hr >= 19; };
const stat = (k, v) => `<div class="stat"><span class="k">${k}</span><span class="v">${v}</span></div>`;

/* "2° warmer than the squeeze" */
function versus(src, blend){
  if(src.current?.tempC == null || blend.tempC == null) return '';
  const d = Math.round(degDelta(src.current.tempC - blend.tempC));
  if(!d) return 'Right on the squeeze.';
  return `${Math.abs(d)}° ${d > 0 ? 'warmer' : 'cooler'} than the squeeze.`;
}

function hoursMarkup(src){
  const start = Math.floor(Date.now() / 3600000), cells = [];
  for(let h = start; h < start + HOURS; h++){
    const r = src.hourly?.get(h);
    if(!r || r.tempC == null) continue;
    cells.push(`<div class="srchour"><span>${h === start ? 'Now' : esc(hourLabel(h))}</span>${iconFor(r.code, 24, isNight(h))}<b>${T(r.tempC)}°</b><i>${r.precip != null && r.precip >= 5 ? Math.round(r.precip) + '%' : ''}</i></div>`);
  }
  return cells.length ? `<h3 class="kicker">Next ${HOURS} hours, by its count</h3><div class="srchours" tabindex="0" aria-label="Hour by hour from this source">${cells.join('')}</div>` : '';
}
function daysMarkup(src){
  const today = todayKey();
  const rows = [...(src.daily?.entries() || [])].filter(([date, r]) => date >= today && (r.hiC != null || r.loC != null)).sort(([a], [b]) => a < b ? -1 : 1).slice(0, DAYS);
  if(!rows.length) return '';
  const day = new Intl.DateTimeFormat('en-US', { weekday: 'short' }), num = new Intl.DateTimeFormat('en-US', { day: 'numeric' });
  return `<h3 class="kicker">Its next ${rows.length === 1 ? 'day' : rows.length + ' days'}</h3><div class="srcdays">${rows.map(([date, r]) => `<div class="srcday">
      <span class="srcdate">${date === today ? 'Today' : `${esc(day.format(noonOf(date)))} <small>${esc(num.format(noonOf(date)))}</small>`}</span>
      ${iconFor(r.code, 24)}<span class="srccond">${esc(codeLabel(r.code))}${r.precip != null && r.precip >= 5 ? ` <i>${Math.round(r.precip)}%</i>` : ''}</span>
      <span class="srchl"><b>${T(r.hiC)}°</b> ${T(r.loC)}°</span></div>`).join('')}</div>`;
}

export function openSourceSheet(id){
  const src = state.sources.find(s => s.id === id);
  if(!src) return;
  const info = sourceInfo(id), blend = consensusCurrent(), c = src.ok ? src.current : null;
  const night = solarPosition(state.loc.lat, state.loc.lon).altitude < -.83;
  const out = (blend.omittedIds || []).includes(id);
  const stats = !c ? '' : [
    c.feelsC != null ? stat('Feels like', `${T(c.feelsC)}°`) : '',
    c.humidity != null ? stat('Humidity', `${Math.round(c.humidity)}<small>%</small>`) : '',
    c.windKmh != null ? stat('Wind', `${W(c.windKmh)}<small>${windUnit()}</small>`) : '',
    c.precip != null ? stat('Rain<i> chance</i>', `${Math.round(c.precip)}<small>%</small>`) : ''
  ].filter(Boolean);

  openSheet({
    title: src.name, className: 'sourcesheet',
    body: `<div class="srchero">
        ${emblemArt(c ? { code: c.code, night, tempC: c.tempC, windKmh: c.windKmh } : null, info.emblem)}
        ${c && c.tempC != null ? `<div class="srctemp" aria-label="${T(c.tempC)} degrees">${T(c.tempC)}<span class="deg">°</span></div>
          ${c.code != null ? `<div class="cond">${iconFor(c.code, 24, night)}<span>${esc(codeLabel(c.code))}</span></div>` : ''}
          <p class="srcvs">${out ? 'Too far from the pack this time, so it sat this squeeze out.' : esc(versus(src, blend))}</p>`
          : `<p class="srcvs">${src.ok ? 'It answered, but with nothing for this hour.' : 'Didn’t answer this time. It’ll get asked again on the next refresh.'}</p>`}
      </div>
      ${stats.length ? `<div class="stats srcstats" style="--n:${stats.length}">${stats.join('')}</div>` : ''}
      ${src.ok ? hoursMarkup(src) + daysMarkup(src) : ''}
      <h3 class="kicker">Who it is</h3>
      ${info.maker ? `<p class="srcmaker">${esc(info.maker)}</p>` : ''}
      ${info.blurb ? `<p>${esc(info.blurb)}</p>` : ''}
      ${info.facts.length ? `<div class="stats srcstats srcfacts" style="--n:${info.facts.length}">${info.facts.map(([k, v]) => stat(esc(k), esc(v))).join('')}</div>` : ''}
      ${info.role ? `<p class="credits"><b>Its vote here:</b> ${esc(info.role)}</p>` : ''}`
  });
}

/* the chips under Second opinions are the way in */
export function wireSourceChips(root){
  $('.chips', root)?.addEventListener('click', e => {
    const b = e.target.closest('[data-src]');
    if(b) openSourceSheet(b.dataset.src);
  });
}
