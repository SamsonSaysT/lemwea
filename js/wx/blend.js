/* BLEND — squeeze every source into one consensus. Math unchanged from the old app. */
import { avg, median, robustSelect, robustAvg, weightedMedian, weightedMeanParts, rangeOf, boundedMapSet } from '../util.js';
import { state, okSources, localDateHour, dateKeyAt, DAILY_DAYS } from '../state.js';
import { pickWeatherCode } from './codes.js';
import { NBM_ID } from './sources.js';

const memo = { current: null, hourly: new Map(), daily: new Map(), dailyCodes: new Map() };
export function resetBlendMemo(){ memo.current = null; memo.hourly.clear(); memo.daily.clear(); memo.dailyCodes.clear(); }

export function consensusCurrent(){
  if(memo.current) return memo.current;
  const pairs = okSources().filter(s => s.current && s.current.tempC != null).map(source => ({ source, row: source.current }));
  const sel = robustSelect(pairs, x => x.row.tempC, 2.8), s = sel.kept;
  const temps = s.map(x => x.row.tempC);
  const precip = robustAvg(s.map(x => x.row.precip), 35);
  return memo.current = {
    tempC: avg(temps),
    feelsC: robustAvg(s.map(x => x.row.feelsC), 2.8),
    humidity: robustAvg(s.map(x => x.row.humidity), 18),
    windKmh: robustAvg(s.map(x => x.row.windKmh), 18),
    code: pickWeatherCode(s.map(x => x.row.code), precip),
    precip,
    spreadC: temps.length > 1 ? Math.max(...temps) - Math.min(...temps) : 0,
    count: s.length, totalCount: pairs.length,
    omittedIds: sel.omitted.map(x => x.source.id), includedIds: s.map(x => x.source.id)
  };
}

export function consensusHourly(hours = 24){
  const start = Math.floor(Date.now() / 3600000), key = `${start}:${hours}`;
  if(memo.hourly.has(key)) return memo.hourly.get(key);
  const out = [], sources = okSources();
  for(let h = start; h < start + hours; h++){
    const pairs = sources.map(source => ({ source, row: source.hourly?.get(h) })).filter(x => x.row && x.row.tempC != null);
    if(!pairs.length) continue;
    const sel = robustSelect(pairs, x => x.row.tempC, 2.8);
    const rows = sel.kept.map(x => x.row);
    const precip = robustAvg(rows.map(r => r.precip), 35);
    out.push({ epochH: h, tempC: avg(rows.map(r => r.tempC)), precip, code: pickWeatherCode(rows.map(r => r.code), precip),
      count: rows.length, totalCount: pairs.length, omittedCount: sel.omitted.length });
  }
  return boundedMapSet(memo.hourly, key, out, 12);
}

/* Daily icon from late morning → afternoon hours. A daily weather_code can mean
   “worst thing possible that day”, which made sunny days show as thunder. */
function representativeDailyCode(date, fallbackRows = []){
  if(memo.dailyCodes.has(date)) return memo.dailyCodes.get(date);
  const codes = [], pp = [];
  for(const s of okSources()){
    if(!s.hourly) continue;
    for(const [h, row] of s.hourly){
      const lp = localDateHour(h);
      if(lp.date === date && lp.hour >= 10 && lp.hour <= 18){ if(row.code != null) codes.push(row.code); if(row.precip != null) pp.push(row.precip); }
    }
  }
  if(codes.length) return boundedMapSet(memo.dailyCodes, date, pickWeatherCode(codes, avg(pp)), 64);
  return pickWeatherCode(fallbackRows.map(r => r.code), avg(fallbackRows.map(r => r.precip)));
}

function deterministicWeight(id, lead){
  /* the two AI models have big grid squares, so they count for less up close and more once the big picture is what matters */
  const early = { ecmwf_ifs:1.45, gfs_seamless:1.25, ukmo_seamless:1.18, icon_seamless:1.05, gem_seamless:1.0, meteofrance_seamless:.95, jma_seamless:.9, ecmwf_aifs025_single:.95, ncep_aigfs025:.9, metno:1.0, brightsky:1.0, nws:1 };
  const medium = { ecmwf_ifs:1.55, gfs_seamless:1.3, ukmo_seamless:1.18, icon_seamless:1.0, gem_seamless:1.0, meteofrance_seamless:.85, jma_seamless:.82, ecmwf_aifs025_single:1.25, ncep_aigfs025:1.05, metno:.9, brightsky:.9, nws:1 };
  return (lead <= 4 ? early : medium)[id] ?? 1;
}
function dailyConfidence(lead, spreadC, ensSpreadC, ensCount){
  const s = typeof spreadC === 'number' ? spreadC : 0, es = typeof ensSpreadC === 'number' ? ensSpreadC : 0;
  if(lead <= 4){ if(s > 5.5 || es > 3.5) return 'low'; if(s > 3.5 || es > 2.6) return 'moderate'; return 'high'; }
  if(s > 5.5 || es > 3.5 || ensCount < 1) return 'low';
  return 'moderate';
}
export const confidenceLabel = c => c === 'high' ? 'High' : c === 'moderate' ? 'Moderate' : 'Low';

/* Lead-time weighting: local/NWS-NBM anchors first, then increasingly ensemble-led. */
export function consensusDaily(days = DAILY_DAYS){
  const todayStr = dateKeyAt(new Date()), key = `${todayStr}:${days}`;
  if(memo.daily.has(key)) return memo.daily.get(key);
  const sources = okSources(), dates = new Set();
  for(const s of sources) s.daily && [...s.daily.keys()].forEach(d => dates.add(d));
  state.detail?.daily && [...state.detail.daily.keys()].forEach(d => dates.add(d));
  const todayNoon = new Date(todayStr + 'T12:00:00Z');

  const result = [...dates].filter(d => d >= todayStr).sort().slice(0, days).map(date => {
    const lead = Math.max(0, Math.round((new Date(date + 'T12:00:00Z') - todayNoon) / 86400000));
    const detail = state.detail?.daily?.get(date) || null;
    const pairs = sources.map(source => ({ source, row: source.daily?.get(date) })).filter(x => x.row && (x.row.hiC != null || x.row.loC != null));
    if(!pairs.length){
      if(!detail || (detail.hiC == null && detail.loC == null)) return null;
      return { date, hiC: detail.hiC, loC: detail.loC, precip: detail.precip, code: detail.code, count: 1, totalCount: 1, omittedCount: 0,
        fallback: true, confidence: 'low', spreadC: null, leadDay: lead, blendMode: 'best-match fallback' };
    }
    /* NWS and the NBM are the anchors below, not two more models in the pack */
    const modelPairs = pairs.filter(x => x.source.id !== 'nws' && x.source.id !== NBM_ID);
    const band = lead <= 4 ? 3.3 : 4.0;
    const hiSel = robustSelect(modelPairs.filter(x => x.row.hiC != null), x => x.row.hiC, band);
    const loSel = robustSelect(modelPairs.filter(x => x.row.loC != null), x => x.row.loC, band);
    const badIds = new Set([...hiSel.omitted, ...loSel.omitted].map(x => x.source.id));
    let keptPairs = modelPairs.filter(x => !badIds.has(x.source.id));
    if(keptPairs.length < Math.max(2, Math.ceil(modelPairs.length * .6))) keptPairs = robustSelect(modelPairs, x => avg([x.row.hiC, x.row.loC]), band).kept;

    const nwsPair = pairs.find(x => x.source.id === 'nws') || null;
    const nbm = state.dailyGuidance?.nbm?.daily?.get(date) || pairs.find(x => x.source.id === NBM_ID)?.row || null;
    const anchors = [];
    if(nwsPair) anchors.push({ id: 'nws', row: nwsPair.row, weight: 1.15 });
    if(nbm) anchors.push({ id: 'nbm', row: nbm, weight: 1.45 });
    else if(detail && (detail.hiC != null || detail.loC != null)) anchors.push({ id: 'bestmatch', row: detail, weight: 1.0 });
    const ensembles = (state.dailyGuidance?.ensembles || []).map(e => ({ id: e.id, weight: e.weight, row: e.daily?.get(date) })).filter(x => x.row);

    const has = (x, k) => typeof x.row[k] === 'number' && isFinite(x.row[k]);
    const blendMetric = k => {
      const det = keptPairs.filter(x => has(x, k)), anc = anchors.filter(x => has(x, k)), ens = ensembles.filter(x => has(x, k));
      const detC = weightedMedian(det, x => x.row[k], x => deterministicWeight(x.source.id, lead));
      const ancC = weightedMedian(anc, x => x.row[k], x => x.weight);
      const ensC = weightedMedian(ens, x => x.row[k], x => x.weight);
      const parts = lead <= 4 ? [{ value: detC, weight: .48 }, { value: ancC, weight: .38 }, { value: ensC, weight: .14 }]
        : lead <= 10 ? [{ value: ensC, weight: .46 }, { value: detC, weight: .30 }, { value: ancC, weight: .24 }]
        : [{ value: ensC, weight: .76 }, { value: detC, weight: .24 }, { value: ancC, weight: .18 }];
      return { value: weightedMeanParts(parts), all: [...det, ...anc, ...ens].map(x => x.row[k]) };
    };
    const hi = blendMetric('hiC'), lo = blendMetric('loC');
    const spreadC = Math.max(rangeOf(hi.all), rangeOf(lo.all));
    const ensSpreadC = median(ensembles.map(x => x.row.spreadC).filter(x => typeof x === 'number'));
    const rowsForWeather = [...keptPairs.map(x => x.row), ...anchors.map(x => x.row)];
    const precip = robustAvg(rowsForWeather.map(r => r.precip), 35) ?? detail?.precip ?? null;
    const used = new Set([...keptPairs.map(x => x.source.id), ...anchors.map(x => x.id), ...ensembles.map(x => x.id)]);
    let hiC = hi.value ?? detail?.hiC ?? null, loC = lo.value ?? detail?.loC ?? null;
    if(hiC != null && loC != null && loC > hiC){ const m = (hiC + loC) / 2; hiC = m; loC = m; }
    return {
      date, hiC, loC, precip, code: representativeDailyCode(date, rowsForWeather) ?? detail?.code ?? null,
      count: used.size, totalCount: pairs.filter(x => x.source.id !== NBM_ID).length + ensembles.length + (nbm ? 1 : 0), omittedCount: badIds.size, fallback: false,
      confidence: dailyConfidence(lead, spreadC, ensSpreadC, ensembles.length), spreadC, ensembleSpreadC: ensSpreadC,
      ensembleCount: ensembles.length, leadDay: lead, anchorCount: anchors.length,
      blendMode: lead <= 4 ? 'local weighted blend' : 'ensemble-weighted blend'
    };
  }).filter(d => d && (d.hiC != null || d.loC != null));
  return boundedMapSet(memo.daily, key, result, 4);
}

/* Today's H/L with a fallback from the hourly blend (evening forecasts roll to “tonight”),
   clamped so the day's high is never below what it is right now. */
export function todayHiLo(today){
  let hi = today?.hiC ?? null, lo = today?.loC ?? null;
  const nowT = consensusCurrent().tempC;
  if(hi == null || lo == null){
    const todayStr = dateKeyAt(new Date());
    const temps = consensusHourly(24).filter(h => localDateHour(h.epochH).date === todayStr).map(h => h.tempC).filter(t => t != null);
    if(nowT != null) temps.push(nowT);
    if(temps.length){ if(hi == null) hi = Math.max(...temps); if(lo == null) lo = Math.min(...temps); }
  }
  if(nowT != null){ if(hi != null) hi = Math.max(hi, nowT); if(lo != null) lo = Math.min(lo, nowT); }
  return { hi, lo };
}
