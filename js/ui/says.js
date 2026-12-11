/* “Lemons says” — the voice. Deterministic daily picks: same line all day, new line tomorrow. */
import { state } from '../state.js';
import { consensusHourly, consensusCurrent } from '../wx/blend.js';
import { smokeAlertActive } from '../wx/air.js';
import { fmt } from './format.js';

export function pickLine(arr, slot = 0){
  const seed = new Date().toISOString().slice(0, 10) + (state.loc?.name || '') + slot;
  let h = 0;
  for(const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return arr[h % arr.length];
}

export function lemonsSays(cur){
  const rain = consensusHourly(18).find(h => h.precip != null && h.precip >= 35);
  const aqi = state.air?.ok && state.air.aqi != null ? state.air.aqi : null;
  const feels = cur.feelsC ?? cur.tempC, c = cur.code;
  const lines = [];
  if(state.alerts?.length){
    const a = (state.alerts[0].event || '').toLowerCase();
    if(a.includes('heat')) lines.push(pickLine(['Actual heat advisory today — this one isn’t a joke. Water, shade, repeat.', 'Heat alert is live. The sun is not your friend today, it’s your landlord.'], 1));
    else if(/winter|snow|ice|blizzard/.test(a)) lines.push(pickLine(['Winter alert’s up. Give the car ten minutes and every other driver a hundred feet.', 'Ice-adjacent alert today. Walk like a penguin, park like a coward.'], 1));
    else if(/storm|thunder|tornado/.test(a)) lines.push(pickLine(['Real storm warning up. Charge the phone, keep the plans loose.', 'The weather service is officially worried, which means you should be at least mildly.'], 1));
    else if(a.includes('flood')) lines.push(pickLine(['Flood alert’s live. Do not test puddles of unknown depth.', 'Flood warning today. That’s not a shortcut, that’s a lake now.'], 1));
    else if(/air quality|smoke/.test(a)) lines.push('Air quality alert is active. If the sky looks smoky, believe the sky — the Air tab has the details.');
    else lines.push('There’s an official alert up — worth an actual glance before heading out.');
  }else if(c >= 95){
    lines.push(pickLine(['Sky’s throwing hands today. Maybe don’t be the tallest thing outside.', 'Thunderstorms around. Free light show, terrible seating.'], 1));
  }else if((c >= 71 && c <= 77) || c === 85 || c === 86){
    lines.push(pickLine(['Snow’s doing its thing. Drive like your deductible depends on it, because it does.', 'Snow day energy. The shovel knows what it did.'], 1));
  }else if(c >= 61){
    lines.push(pickLine(['It’s wet out. The ground has called dibs on your socks.', 'Rain’s here. The wipers are finally earning their keep.', 'Proper rain today. Good day to be a duck, decent day to be indoors.'], 1));
  }else if(c >= 51){
    lines.push(pickLine(['Not real rain, just the sky being passive-aggressive.', 'Drizzle. Too wet to ignore, too weak to respect.'], 1));
  }else if(c === 45 || c === 48){
    lines.push(pickLine(['Foggy out. Headlights on, main character mode off.', 'Visibility’s doing that spooky thing. Drive like everyone else can’t see either, because they can’t.'], 1));
  }else if(c != null && c <= 1){
    lines.push(pickLine(['Zero excuses out there. The sky did its job — your turn.', 'Sun’s out doing overtime. Go stand in it like a lizard.', 'Not a cloud with a job in sight.'], 1));
  }else if(c === 2){
    lines.push(pickLine(['Sun and clouds are splitting custody today.', 'A few clouds loitering, nothing organized.'], 1));
  }else{
    lines.push(pickLine(['The sky picked gray and committed to the bit.', 'Full blanket mode up there. Cozy or bleak — dealer’s choice.'], 1));
  }
  if(feels != null){
    if(feels >= 33) lines.push('And it’s stupid hot — hydrate before you evaporate.');
    else if(feels <= -12) lines.push('It’s the kind of cold your car audibly complains about.');
    else if(feels <= -4) lines.push('Genuinely cold. Gloves are not a fashion statement today.');
  }
  if(rain && c < 51) lines.push(`Dry for now, but rain shows up around ${fmt('h', { hour: 'numeric' }).format(new Date(rain.epochH * 3600000))} — plan the errands accordingly.`);
  else if(!rain && c < 51) lines.push(pickLine(['No rain on the radar for a while. The lawn is on its own.', 'Nothing wet in the pipeline for the next few hours.'], 2));
  if(aqi != null && aqi > 100) lines.push('Also the air’s a bit chewy today — details on the Air tab.');
  return lines.join(' ');
}

export function airSays(a){
  if(smokeAlertActive() && a.source !== 'ground')
    return 'There’s an active air quality alert, and this reading comes from a model that regularly misses smoke. Believe the sky and the ground sensors over this number — limit time outside.';
  const cur = consensusCurrent(), aqi = a.aqi, lines = [];
  if(aqi == null) lines.push('No score came back, so officially the air is a mystery. Breathe at your own pace.');
  else if(aqi <= 50) lines.push(pickLine(['Air’s basically filtered today. Breathe as much as you want, it’s free.', 'Clean air, no notes.', 'The air passed inspection. Lungs may proceed.'], 7));
  else if(aqi <= 100) lines.push(pickLine(['Air’s mid but breathable. You’ve inhaled worse at a bonfire.', 'Not spa-grade air, but it’ll do the job.'], 7));
  else if(aqi <= 150) lines.push(pickLine(['A bit chewy out there — sensitive lungs get a heads-up, everyone else carry on.', 'The air has texture today. If your lungs are picky, keep the hard cardio inside.'], 7));
  else lines.push(pickLine(['Air’s genuinely junky right now. Great day for indoor hobbies.', 'The air is doing crimes. Windows shut, blender on, make lemonade instead.'], 7));
  if(cur.code != null && cur.code >= 61 && cur.code < 95) lines.push('Upside: the rain is rinsing the air as we speak.');
  else if(cur.windKmh != null && cur.windKmh >= 22) lines.push('The wind’s out here doing free duct cleaning, so it should keep moving.');
  else if(aqi != null && aqi > 100 && cur.code != null && cur.code <= 1) lines.push('Still air and sunshine means it’ll probably sit like this a while.');
  const loud = (a.pollen || []).find(([, v]) => v != null && v > 50);
  if(loud) lines.push(`Pollen-wise, ${loud[0].toLowerCase()} is the loudest one out today — allergies, brace.`);
  return lines.join(' ');
}
