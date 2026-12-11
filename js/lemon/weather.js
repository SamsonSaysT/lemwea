/* Turns the actual weather at the spot into how the lemon looks: where the light comes
   from (real sun position), its colour (golden hour, overcast, moonlight), and what's on
   the peel (beads, frost, snow). Pure function — no three.js in here. */
import { solarPosition, moonPhase } from '../ui/sky.js';
import { isWet, isSnow } from '../wx/codes.js';
import { clamp, lerp } from '../util.js';

const mixHex = (a, b, t) => {
  const pa = [a >> 16 & 255, a >> 8 & 255, a & 255], pb = [b >> 16 & 255, b >> 8 & 255, b & 255];
  return pa.map((v, i) => Math.round(lerp(v, pb[i], clamp(t, 0, 1)))).reduce((s, v) => (s << 8) | v, 0);
};

export function lemonWeather({ lat = 42, lon = -83, code = 2, tempC = 15, windKmh = 8, cloud = null, alerts = [], now = new Date() } = {}){
  const sun = solarPosition(lat, lon, now), alt = sun.altitude;
  /* viewer faces the equator: morning light from the left, evening from the right */
  const rel = (lat >= 0 ? sun.azimuth - 180 : -sun.azimuth) * Math.PI / 180;
  const night = clamp((-alt + 1) / 7, 0, 1);            // 0 day … 1 full night (civil twilight blend)
  const moon = moonPhase();
  const elev = night > .5 ? 32 : clamp(alt, 6, 70);     // keep the key light usefully above the horizon
  const e = elev * Math.PI / 180;
  const dir = night > .5 ? [-.55, .55, 1.15] : [Math.sin(rel) * Math.cos(e) * 1.4, Math.sin(e) * 1.6 + .25, .9 + .4 * Math.cos(rel) * Math.cos(e)];

  const c = cloud != null ? clamp(cloud / 100, 0, 1) : (code === 3 ? .9 : code === 2 ? .5 : code <= 1 ? .1 : .85);
  const golden = clamp(1 - (alt - 2) / 16, 0, 1) * (1 - night);
  /* at night the lemon is lit like it's sitting under a porch light (warm, low, from the front)
     with the moon as a cool rim from behind — moonlight alone turns yellow into olive */
  let keyColor = mixHex(0xfff4e6, 0xffb468, golden * .85);
  keyColor = mixHex(keyColor, 0xeef0f2, c * .6 * (1 - night));
  keyColor = mixHex(keyColor, 0xffcf8a, night);
  let keyI = lerp(3.0, 1.25, c) * (1 - night) + night * 2.1;
  let env = lerp(.55, .95, c) * (1 - night) + night * .2;
  const hemiSky = mixHex(0xfff7e0, 0x2c3660, night), hemiGround = mixHex(0xd8cfa8, 0x15150f, night);
  const rimColor = mixHex(0xffe7a8, 0xa9bcff, night);

  const storm = code != null && code >= 95;
  const wet = isWet(code) ? (code >= 51 && code <= 57 ? .55 : 1) : 0;
  const snowing = isSnow(code);
  const frost = tempC != null && tempC <= 0 ? clamp(.3 + (-tempC) / 12, 0, .85) : (code === 56 || code === 57 || code === 66 || code === 67 ? .6 : 0);
  const fog = code === 45 || code === 48 ? .2 : 0;
  if(storm){ keyI *= .7; env *= .8; }
  if(fog){ keyI *= .7; }
  const hot = tempC != null && tempC >= 30 && c < .5 && night < .5;

  return {
    light: { dir, color: keyColor, intensity: keyI },
    rimIntensity: lerp(1.1, .5, c) * (1 - night) + night * (1.2 + 1.6 * moon.frac), rimColor,
    hemi: { sky: hemiSky, ground: hemiGround, intensity: .35 + night * .25 },
    env, night, shadow: lerp(.24, .1, Math.max(c, night)) * (fog ? .6 : 1), shadowStretch: clamp(1 + (1 - Math.sin(e)) * .9, 1, 1.9), lightX: dir[0],
    wet, frost, snow: snowing ? .85 : 0, fog,
    rain: wet ? (code >= 51 && code <= 57 ? .45 : code === 82 || code >= 95 ? 1 : .75) : 0,
    snowfall: snowing ? (code === 75 || code === 86 ? 1 : .6) : 0,
    storm, wind: clamp((windKmh || 0) / 45, 0, 1), hot,
    alerting: alerts.length > 0
  };
}
