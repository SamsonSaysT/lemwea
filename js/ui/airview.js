/* Air tab: AQI (ground monitors first), pollen, the day's curve, NOAA smoke map. */
import { $, esc } from '../util.js';
import { state } from '../state.js';
import { aqiLabel, pollenLabel, hrrrSmokeCandidates } from '../wx/air.js';
import { airSays } from './says.js';
import { hourLabel } from './format.js';
import { refreshPager } from './app.js';

const band = v => v == null ? 'na' : v <= 50 ? 'good' : v <= 100 ? 'mod' : v <= 150 ? 'usg' : v <= 200 ? 'bad' : 'awful';

function initSmokeMap(root){
  const img = $('#smokeimg', root);
  if(!img || img.dataset.probed) return;
  img.dataset.probed = '1';
  const list = hrrrSmokeCandidates();
  let i = 0;
  const next = () => {
    if(i >= list.length) return;   /* all missed: link-only section stays */
    const url = list[i++], probe = new Image();
    probe.onload = () => { img.src = url; img.classList.add('loaded'); refreshPager(); };
    probe.onerror = next;
    probe.src = url;
  };
  next();
}

export function renderAir(root){
  const a = state.air;
  if(!a || !a.ok){ root.innerHTML = `<div class="msg"><h2>Air read is being shy.</h2><p>Air quality and pollen didn’t come back for this spot.</p></div>`; return; }
  const pollen = (a.pollen || []).slice(0, 4);
  const hours = (a.hourly || []).filter((_, i) => i % 3 === 0).slice(0, 8);
  const gauge = a.aqi != null ? Math.min(100, a.aqi / 300 * 100) : 0;
  const statsGround = a.source === 'ground' && a.groundPollutants?.length;
  root.innerHTML = `<div class="air">
    <div class="airhero aq-${band(a.aqi)}">
      <span class="kicker">Air quality</span>
      <div class="bigtemp airscore">${a.aqi != null ? Math.round(a.aqi) : '—'}<span class="unit">AQI</span></div>
      <div class="cond"><span class="aqdot"></span><span>${esc(aqiLabel(a.aqi))}</span></div>
      <div class="aqgauge" aria-hidden="true"><i style="left:${gauge.toFixed(1)}%"></i></div>
      ${a.dominant ? `<div class="hilo"><span>driven by ${esc(a.dominant)}</span><span>${a.source === 'ground' ? `AirNow ground monitors${a.obsLabel ? ' · ' + esc(a.obsLabel) : ''}` : 'NowCast · model'}</span></div>` : ''}
    </div>
    <p class="says"><span class="kicker">Lemons says</span>${esc(airSays(a))}</p>
    <div class="stats">${statsGround
      ? a.groundPollutants.slice(0, 4).map(p => `<div class="stat"><span class="k">${esc(p.name)}</span><span class="v">${Math.round(p.aqi)}<small>AQI</small></span></div>`).join('')
      : [['PM2.5', a.pm25], ['PM10', a.pm10], ['Ozone', a.ozone], ['NO₂', a.no2]].map(([k, v]) => `<div class="stat"><span class="k">${k}</span><span class="v">${v != null ? Math.round(v) : '—'}<small>µg/m³</small></span></div>`).join('')}</div>
    ${pollen.length ? `<section class="airsection"><h3 class="kicker">Pollen</h3><div class="airrows">${pollen.map(([n, v]) => `<div class="airrow"><span>${esc(n)}</span><b>${esc(pollenLabel(v))}</b><small>${Math.round(v)} grains/m³</small></div>`).join('')}</div></section>` : ''}
    <section class="airsection"><h3 class="kicker">Through the day</h3>
      <div class="airtimeline">${hours.length ? hours.map(h => `<div class="airtime aq-${band(h.aqi)}"><span>${esc(hourLabel(h.epochH))}</span><b>${h.aqi != null ? Math.round(h.aqi) : '—'}</b><i></i></div>`).join('') : '<p class="muted">No hourly air read came back.</p>'}</div>
    </section>
    <section class="airsection"><h3 class="kicker">Smoke map</h3>
      <img id="smokeimg" alt="NOAA HRRR near-surface smoke forecast" loading="lazy">
      <p class="note"><a href="https://rapidrefresh.noaa.gov/hrrr/HRRRsmoke/" target="_blank" rel="noopener">Open NOAA’s HRRR-Smoke viewer ↗</a></p>
    </section>
    <p class="note">${a.source === 'ground' ? 'Headline and pollutant numbers are live EPA AirNow ground-monitor readings — the same feed as airnow.gov. They post hourly.' : 'AQI computed here with EPA NowCast + 2024 breakpoints from CAMS model data. In heavy smoke, ground sensors can read worse than any model.'}</p>
  </div>`;
  initSmokeMap(root);
}
