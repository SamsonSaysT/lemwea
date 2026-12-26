/* Who each source is, in a few lines, and the emblem it wears in its pop-up.

   The emblems are drawn for this site (none of them is anyone's real logo): a small picture for
   each source in the lemon's own ink-and-cream, sitting on a lemon-shaped plate so the weather
   lands on it the same way it lands on the lemon. Each is a 100×100 drawing:
   em-f = cream shape with an ink edge · em-l = ink line · em-d = solid ink. */
const PIC = {
  /* a desk globe: the whole planet, the long view */
  globe: `<circle class="em-f" cx="50" cy="40" r="30"/><ellipse class="em-l" cx="50" cy="40" rx="12" ry="30"/><path class="em-l" d="M20 40h60M25 24h50M25 56h50M50 70v14M30 90h40"/>`,
  /* a model that learned: dots and the lines between them */
  net: `<path class="em-l" d="M50 16 18 42 30 82h40l12-40ZM50 16v36M18 42l32 10M82 42 50 52M30 82l20-30M70 82 50 52"/><circle class="em-f" cx="50" cy="16" r="8"/><circle class="em-f" cx="18" cy="42" r="8"/><circle class="em-f" cx="82" cy="42" r="8"/><circle class="em-f" cx="30" cy="82" r="8"/><circle class="em-f" cx="70" cy="82" r="8"/><circle class="em-d" cx="50" cy="52" r="8"/>`,
  /* a weather satellite */
  satellite: `<g transform="rotate(-38 50 50)"><rect class="em-f" x="38" y="32" width="24" height="34" rx="4"/><rect class="em-f" x="5" y="37" width="27" height="24" rx="3"/><rect class="em-f" x="68" y="37" width="27" height="24" rx="3"/><path class="em-l" d="M32 49h6M62 49h6M18.5 37v24M81.5 37v24M50 66v8M39 76q11 13 22 0"/></g>`,
  /* a chip with the wind inside */
  chip: `<rect class="em-f" x="25" y="25" width="50" height="50" rx="9"/><path class="em-l" d="M38 25V13M50 25V13M62 25V13M38 75v12M50 75v12M62 75v12M25 38H13M25 50H13M25 62H13M75 38h12M75 50h12M75 62h12"/><path class="em-l" d="M36 45h17a5 5 0 1 0-5-5M36 56h23a5 5 0 1 1-5 5"/>`,
  /* a blender: many models in, one glass out */
  blender: `<path class="em-f" d="M28 18h44l-5 44H33Z"/><path class="em-l" d="M24 18h52M70 28h9v16H68M31 40c5-4 9-4 13 0s8 4 12 0 8-4 12 0"/><path class="em-f" d="M30 62h40l7 26H23Z"/><circle class="em-d" cx="50" cy="75" r="5"/>`,
  /* twenty triangles wrapped round the globe */
  icosa: `<path class="em-f" d="M50 10 85 30v40L50 90 15 70V30Z"/><path class="em-l" d="M50 32 73 68H27ZM50 10v22M85 30 50 32 15 30M85 30 73 68l12 2M15 30l12 38-12 2M50 90 27 68M50 90 73 68"/>`,
  umbrella: `<path class="em-f" d="M12 54C12 30 30 14 50 14s38 16 38 40c-6-7-13-7-19 0-6-7-13-7-19 0-6-7-13-7-19 0-6-7-13-7-19 0Z"/><path class="em-l" d="M50 7v7M50 48v31a8 8 0 0 1-16 0"/>`,
  /* a wind vane */
  vane: `<path class="em-l" d="M50 34v54M34 88h32M32 62h36M32 57v10M68 57v10"/><path class="em-f" d="M18 22h46v-9l20 15-20 15v-9H18l9-6Z"/><circle class="em-d" cx="50" cy="28" r="4"/>`,
  maple: `<path class="em-f" d="M50 8 56 20 64 16 61 34 72 26 74 34 86 32 81 46 88 50 70 64 73 72 53 69V90H47V69L27 72 30 64 12 50 19 46 14 32 26 34 28 26 39 34 36 16 44 20Z"/>`,
  /* the sun coming up behind a mountain */
  sunrise: `<circle class="em-f" cx="52" cy="40" r="21"/><path class="em-l" d="M52 7v6M24 15l4 5M80 15l-4 5M12 38h6M86 38h6"/><path class="em-f" d="M6 88 36 50c4-5 8-5 12 0l9 11 6-7c3-4 7-4 10 0L94 88Z"/><path class="em-l" d="M27 62l8 6 7-7 7 7"/>`,
  /* a radar dome on its tower */
  radar: `<circle class="em-f" cx="50" cy="31" r="22"/><path class="em-l" d="M50 9v44M31 20l38 22M69 20 31 42"/><path class="em-f" d="M40 53h20l8 35H32Z"/><path class="em-l" d="M36 70h28M40 54l24 16M60 54 36 70M26 88h48"/>`,
  /* peaks over water */
  fjord: `<path class="em-f" d="M6 68 30 24l14 22 12-18 38 40Z"/><path class="em-l" d="M22 39l8 8 6-7M49 37l7 7 7-7M8 82c7-6 14-6 21 0s14 6 21 0 14-6 21 0 14 6 21 0"/>`,
  suncloud: `<circle class="em-f" cx="63" cy="36" r="17"/><path class="em-l" d="M63 8v6M85 14l-4 5M93 36h-6M41 14l4 5"/><path class="em-f" d="M28 84h44a15 15 0 0 0 2-30 21 21 0 0 0-40-6 18 18 0 0 0-6 36Z"/>`,
  thermometer: `<path class="em-f" d="M42 18a8 8 0 0 1 16 0v38a17 17 0 1 1-16 0Z"/><path class="em-l" d="M50 32v30M67 22h8M67 34h8M67 46h8"/><circle class="em-d" cx="50" cy="70" r="8"/>`
};

/* facts: [what, value] ×3, kept short enough to sit three across on a phone */
const INFO = {
  ecmwf_ifs: {
    pic: 'globe', maker: 'European Centre for Medium-Range Weather Forecasts',
    blurb: 'The one the other models get argued against. A weather centre funded by a few dozen European countries runs it, and it has sat at the top of the global scoreboards for years.',
    facts: [['Grid', '9 km'], ['Looks ahead', '15 days'], ['Kind', 'Physics']],
    role: 'Heaviest vote in the daily blend.'
  },
  ecmwf_aifs025_single: {
    pic: 'net', maker: 'European Centre for Medium-Range Weather Forecasts',
    blurb: 'Same weather centre, different brain: a machine-learning model that learned from decades of past weather instead of working the physics out each time. Sharp on the big picture a few days ahead. Its grid squares are big, so right on a lakeshore or in the hills it can run a degree or two off.',
    facts: [['Grid', '28 km'], ['Looks ahead', '15 days'], ['Kind', 'AI']],
    role: 'Light vote for the first days, a heavier one further out.'
  },
  gfs_seamless: {
    pic: 'satellite', maker: 'NOAA · U.S. National Weather Service',
    blurb: 'America’s global model, run four times a day. Over the U.S. the first two days are sharpened with NOAA’s high-resolution short-range model, so it’s at its best close in.',
    facts: [['Grid', '13 km'], ['Looks ahead', '16 days'], ['Kind', 'Physics']],
    role: 'Second-heaviest vote in the daily blend.'
  },
  ncep_aigfs025: {
    pic: 'chip', maker: 'NOAA · U.S. National Weather Service',
    blurb: 'NOAA’s AI version of the GFS, built on Google DeepMind’s GraphCast and switched on in December 2025. It runs on a sliver of the computer time and is good at the broad pattern. Big grid squares, same as the other AI model.',
    facts: [['Grid', '28 km'], ['Looks ahead', '16 days'], ['Kind', 'AI']],
    role: 'A light vote, slightly more further out.'
  },
  ncep_nbm_conus: {
    pic: 'blender', maker: 'NOAA · U.S. National Weather Service',
    blurb: 'Not one model but the National Blend of Models: dozens of them squeezed together and corrected against what thermometers actually read. This site’s whole idea, done by the professionals. U.S. only.',
    facts: [['Grid', '2.5 km'], ['Looks ahead', '10 days'], ['Kind', 'Blend']],
    role: 'Counts as a source right now and hour by hour, and anchors the daily highs and lows.'
  },
  icon_seamless: {
    pic: 'icosa', maker: 'Deutscher Wetterdienst · Germany',
    blurb: 'Germany’s weather service runs this one on a mesh of triangles wrapped around the globe, which is where the name comes from. Extra sharp over Europe, a solid second opinion everywhere else.',
    facts: [['Grid', '13 km'], ['Looks ahead', '7 days'], ['Kind', 'Physics']],
    role: 'A middle vote. Drops out after a week.'
  },
  ukmo_seamless: {
    pic: 'umbrella', maker: 'Met Office · United Kingdom',
    blurb: 'The Met Office’s Unified Model, out of Exeter. One of the big global models; over Britain it hands off to a much finer version of itself.',
    facts: [['Grid', '10 km'], ['Looks ahead', '7 days'], ['Kind', 'Physics']],
    role: 'Third-heaviest vote. Drops out after a week.'
  },
  meteofrance_seamless: {
    pic: 'vane', maker: 'Météo-France',
    blurb: 'France’s ARPEGE model, with the very fine AROME model taking over across France itself. Short memory: it only looks four days ahead, then leaves the room.',
    facts: [['Grid', '25 km'], ['Looks ahead', '4 days'], ['Kind', 'Physics']],
    role: 'A lighter vote, first four days only.'
  },
  gem_seamless: {
    pic: 'maple', maker: 'Environment and Climate Change Canada',
    blurb: 'Canada’s model. Its high-resolution run covers Canada and the northern U.S. for the first two days, then the global model takes over for the rest.',
    facts: [['Grid', '15 km'], ['Looks ahead', '10 days'], ['Kind', 'Physics']],
    role: 'A middle vote.'
  },
  jma_seamless: {
    pic: 'sunrise', maker: 'Japan Meteorological Agency',
    blurb: 'Japan’s global model. It’s built for the far side of the Pacific and has the biggest grid squares of the bunch out here, so it gets the lightest vote. Still worth having: when even Tokyo agrees, it’s probably happening.',
    facts: [['Grid', '55 km'], ['Looks ahead', '11 days'], ['Kind', 'Physics']],
    role: 'Lightest vote in the daily blend.'
  },
  nws: {
    pic: 'radar', maker: 'U.S. National Weather Service',
    blurb: 'The only humans in the room. Forecasters at the local Weather Service office look over the models, argue, and publish this. U.S. only.',
    facts: [['Grid', '2.5 km'], ['Looks ahead', '7 days'], ['Kind', 'People']],
    role: 'An anchor for the daily highs and lows, alongside NOAA’s blend.'
  },
  metno: {
    pic: 'fjord', maker: 'Norwegian Meteorological Institute',
    blurb: 'Norway’s free worldwide forecast, the one behind Yr. Outside the Nordic countries it starts from ECMWF’s data and adds its own polish.',
    facts: [['Covers', 'Worldwide'], ['Looks ahead', '9 days'], ['Kind', 'Tuned ECMWF']],
    role: 'An ordinary vote. It doesn’t give a rain chance.'
  },
  brightsky: {
    pic: 'suncloud', maker: 'Bright Sky · Deutscher Wetterdienst data',
    blurb: 'An open-source doorway to the German weather service’s point forecasts. Germany only, so it only shows up when the spot is there.',
    facts: [['Covers', 'Germany'], ['Looks ahead', '10 days'], ['Kind', 'Station forecast']],
    role: 'An ordinary vote.'
  },
  om_best: {
    pic: 'thermometer', maker: 'Open-Meteo',
    blurb: 'The spare tyre. Open-Meteo’s own pick of the best model for the spot, used only when the model-by-model feed doesn’t answer.',
    facts: [['Covers', 'Worldwide'], ['Looks ahead', '16 days'], ['Kind', 'Best match']],
    role: 'Stands in for all the models when they’re unreachable.'
  }
};
const UNKNOWN = { pic: 'thermometer', maker: '', blurb: '', facts: [], role: '' };

export function sourceInfo(id){
  const i = INFO[id] || UNKNOWN;
  return { ...i, emblem: PIC[i.pic] || PIC.thermometer };
}
export const EMBLEMS = PIC;
