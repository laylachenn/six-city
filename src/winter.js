// Six City seasons and winter: the in-game calendar, which weather each season gets, how snow piles up and melts,
// how slippery the streets are, and the trees through the year. No page code here, so it can be unit-tested
// (node --test tests/). The page (src/game/32-winter.js and src/game/02-sky.js) uses it.
//
// A year is 16 in-game days (each day is about 12 real minutes): four days each of spring, summer, fall and winter.
// A new save starts on the day that matches today's real date, so in late November winter is only a day away.

export const SEASONS = ['Spring', 'Summer', 'Fall', 'Winter'];
export const SEASON_ICON = { Spring: '🌷', Summer: '☀️', Fall: '🍂', Winter: '❄️' };
export const DAYS = 4; // per season
export const YEAR = DAYS * SEASONS.length;
// the setting on the start screen: follow the calendar, or keep it winter (or summer) all the time
export const MODES = ['auto', 'winter', 'summer'];

const clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);
const mod = (a, b) => ((a % b) + b) % b;

// the day a new save starts on, from a real date (Dec-Feb winter, Mar-May spring, Jun-Aug summer, Sep-Nov fall)
export function dayFromDate(d) {
  const m = d.getMonth(), s = [3, 3, 0, 0, 0, 1, 1, 1, 2, 2, 2, 3][m];
  const k = mod(m - [2, 5, 8, 11][s], 12); // months into the season, 0..2
  const into = (k * 30 + Math.min(d.getDate(), 30) - 1) / 90; // 0..1 through the season
  return s * DAYS + Math.min(DAYS - 1, Math.floor(into * DAYS));
}

// day may carry a fraction (time of day / 24); mode is one of MODES
export function seasonOf(day, mode = 'auto') {
  if (mode === 'winter') return 'Winter';
  if (mode === 'summer') return 'Summer';
  return SEASONS[Math.floor(mod(day, YEAR) / DAYS)];
}
export const dayOfSeason = day => Math.floor(mod(day, YEAR)) % DAYS + 1; // 1..4

// how cold it is, 0..1: winter is freezing; the last day of fall and the first of spring can go either way
export function coldness(day, mode = 'auto') {
  if (mode !== 'auto') return mode === 'winter' ? 1 : 0;
  const d = mod(day, YEAR);
  if (d >= 3 * DAYS) return 1;
  if (d >= 3 * DAYS - 1) return 0.5 + 0.5 * (d - (3 * DAYS - 1)); // last day of fall: cooling off
  if (d < 1) return 1 - 0.5 * d; // first day of spring: thawing
  if (d < 1.5) return 0.5 - (d - 1);
  return 0;
}

// the trees: bare = share of leaves gone (0 summer, ~1 winter), autumn = how far leaves have turned (0 green .. 1 red-orange)
export function foliage(day, mode = 'auto') {
  if (mode === 'winter') return { bare: 1, autumn: 1 };
  if (mode === 'summer') return { bare: 0, autumn: 0 };
  const d = mod(day, YEAR);
  if (d < DAYS) { const t = d / DAYS; return { bare: clamp01(1 - t * 1.6), autumn: clamp01(.6 - t * 3) }; } // spring: buds come back
  if (d < 2 * DAYS) return { bare: 0, autumn: 0 };
  if (d < 3 * DAYS) { const t = (d - 2 * DAYS) / DAYS; return { bare: clamp01((t - .45) * 1.6), autumn: clamp01(t * 1.6) }; } // fall: turn, then drop
  return { bare: 1, autumn: 1 };
}

/* --- weather. Modes (src/game/02-sky.js has how each one looks): 0 Clear, 1 Cloudy, 2 Overcast, 3 Rain, 4 Storm, 5 Snow, 6 Blizzard */
export const W = { CLEAR: 0, CLOUDY: 1, OVERCAST: 2, RAIN: 3, STORM: 4, SNOW: 5, BLIZZARD: 6 };
const WARM = [[0, 1, 1], [0, 2, 3], [1, 3, 3], [2, 4, 3], [3], [2, 2, 3], [4, 3]]; // snow turns back to rain in a thaw
const COLD = [[0, 1, 1], [0, 2, 5], [1, 5, 5], [5, 2], [6, 5], [2, 6, 5, 2], [5, 5, 2]];
// the next weather after `mode`; cold is coldness(); r() is a random number in [0,1)
export function nextWeather(mode, cold, r = Math.random) {
  const freeze = cold > 0 && r() < cold;
  const opts = (freeze ? COLD : WARM)[mode] || [0];
  return opts[Math.floor(r() * opts.length) % opts.length];
}
// rain falls as snow when it's freezing (and snow as rain in a thaw)
export function settle(mode, cold) {
  if (cold >= 1) return mode === W.RAIN ? W.SNOW : mode === W.STORM ? W.BLIZZARD : mode;
  if (cold <= 0) return mode === W.SNOW ? W.RAIN : mode === W.BLIZZARD ? W.STORM : mode;
  return mode;
}

/* --- snow on the ground, 0..1. snow = how hard it's falling (1 snow, 1.6 blizzard); day = daylight 0..1.
   It covers the city in about a minute of steady snow, stays while it's freezing (the sun wears it down a little),
   and melts over a couple of minutes once it warms up. */
export function stepCover(cover, snow, cold, day, dt) {
  if (snow > .05 && cold > 0) return clamp01(cover + dt / 60 * snow);
  if (cold >= .75) return clamp01(cover - dt / 1500 * day);
  return clamp01(cover - dt / 120 * (1 + day));
}

// how slippery the roads are, 0..1: packed snow and slush, worst while it's coming down and before the ploughs get there
export const slickness = (cover, snow) => clamp01(cover * .75 + Math.min(snow, 1.6) * .15);
// what slickness does to a car: grip and braking go first, acceleration a bit
export function carFeel(slick) {
  const s = clamp01(slick);
  return { grip: 1 - .58 * s, accel: 1 - .3 * s, brake: 1 - .45 * s };
}

/* --- skating at Nathan Phillips Square: a lap is a full turn around the rink's centre (either way round).
   lapStep keeps a running angle; returns how many new laps were finished. */
export function lapStep(state, x, z, cx, cz) {
  const a = Math.atan2(x - cx, z - cz);
  if (state.a === undefined) { state.a = a; state.sum = 0; return 0; }
  let d = a - state.a; d = mod(d + Math.PI, 2 * Math.PI) - Math.PI;
  state.a = a; state.sum += d;
  let n = 0; while (Math.abs(state.sum) >= 2 * Math.PI - 1e-6) { state.sum -= Math.sign(state.sum) * 2 * Math.PI; n++; }
  return n;
}

// what a snowball hit gets you from a passer-by: most laugh it off, some throw one back, a few want to fight
export function snowballReaction(r = Math.random) {
  const v = r();
  return v < .45 ? 'laugh' : v < .8 ? 'throw' : v < .92 ? 'flee' : 'fight';
}
