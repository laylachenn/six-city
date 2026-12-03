// Adaptive resolution: watches for missed frames (stutter) rather than average fps. A game at ~50 fps on a 60 Hz screen is
// mostly hitting 60 with a fifth of its frames late, and an fps threshold never sees that. Pure, so it's unit-tested
// (tests/adaptres.test.mjs); src/game/28-main.js feeds it every frame's length and applies the pixel ratio it returns.
//
// · a frame is missed when it takes over 1.5× the display's refresh interval, estimated from the quickest recent frames
//   (works for 60, 120 and 144 Hz screens, and follows the window to a different screen); never taken as slower than 50 Hz,
//   so a game held at a steady 30 fps counts as missing every other refresh rather than passing for a 30 Hz screen
// · more than 5% missed (three stutters a second) for 1.5 s: down 0.15 (at most every 2.25 s, never below MIN)
// · under 2% missed for 6 s: up 0.1, but not for 20 s after a drop, and for a minute staying 0.1 under the level that stuttered
// · if misses don't drop at all after a drop (the CPU is the limit, not pixels), go back up and don't lower again for 20 s (doubling each time
//   in a row, up to 5 minutes)
// · stalls over 0.25 s (loading, teleports, a hidden tab) are ignored, and it doesn't lower for 5 s after one, while the area streams in
// · stuck(s): still over 5% missed for 6 s with nothing left for resolution to do (at MIN, or held off because lowering didn't help).
//   Sooner when it's severe: over half the frames missed for three windows (~2 s) is stuck at any resolution.
//   Also stuck after a run of very slow frames (0.25-5 s each, 10 or more in a row and 5 s in all), which otherwise pass for stalls.
//   The game then lowers the graphics quality preset (shadows, ambient occlusion, post-processing) and calls relieve(s)

export const REF_MAX = 1 / 50, MIN = 0.6, WINDOW = 0.75, SEVERE = 0.5, BAD = 0.05, GOOD = 0.02, DOWN = 0.15, UP = 0.1;

export function create() {
  return { t: 0, w: 0, n: 0, miss: 0, wmin: Infinity, ref: 0, badN: 0, goodN: 0, last: -1e9, holdUp: 0, ceil: Infinity, ceilUntil: 0, noDown: 0, check: null, quiet: 0, lock: 0, stuckN: 0, stuckHold: 0, slowN: 0, slowT: 0, severeN: 0 };
}

const snap = v => Math.round(v * 20) / 20;

// one frame of `dt` seconds at pixel ratio `pr` (the most the current quality setting allows is `cap`). Returns the pixel ratio to use.
export function step(s, dt, pr, cap) {
  // a run of very slow frames (0.25-5 s each, 10 or more in a row, 5 s in all) is a slow machine rather than a stall: stuck straight away
  if (dt > 0.25 && dt <= 5) { s.slowN++; s.slowT += dt; if (s.slowN >= 10 && s.slowT >= 5) s.stuckN = STUCK; }
  else { s.slowN = 0; s.slowT = 0; }
  if (!(dt > 0) || dt > 0.25) { s.w = 0; s.n = 0; s.miss = 0; s.wmin = Infinity; s.badN = 0; s.quiet = s.t + 5; return Math.min(pr, cap); }
  s.t += dt; s.w += dt; s.n++; if (dt < s.wmin) s.wmin = dt;
  const late = s.ref && dt > s.ref * 1.5;if (late) s.miss++;
  if (s.check && s.t > s.check.from) { s.check.n++; if (late) s.check.m++; } // skip the hitch of rebuilding the buffers
  if (pr > cap) return cap;
  if (s.w < WINDOW) return pr;

  // end of a window: refresh estimate (may drift up 2% a window, to follow a slower screen), miss rate, decide
  s.ref = Math.min(REF_MAX, s.ref ? Math.min(s.wmin, s.ref * 1.02) : s.wmin);
  const rate = s.n ? s.miss / s.n : 0;
  s.w = 0; s.n = 0; s.miss = 0; s.wmin = Infinity;
  s.badN = rate > BAD ? s.badN + 1 : 0;
  s.goodN = rate < GOOD ? s.goodN + 1 : 0;
  s.stuckN = rate > BAD && (pr <= MIN || s.t < s.noDown) && s.t >= s.quiet && s.t >= s.stuckHold ? s.stuckN + 1 : 0;
  // severe (over half the frames missed, under ~40 fps on a 60 Hz screen) for three windows: stuck now, without walking resolution
  // down step by step first; a preset is the bigger saving and resolution fine-tunes after it
  s.severeN = rate > SEVERE ? s.severeN + 1 : 0;
  if (s.severeN >= 3 && s.t >= s.quiet && s.t >= s.stuckHold) s.stuckN = STUCK;

  // a drop is judged on the frames in the three windows after it: if misses didn't fall at all, resolution wasn't the problem
  if (s.check && s.t >= s.check.at) {
    const c = s.check; s.check = null;
    if (c.n > 20 && c.m / c.n >= c.rate * 0.95) { s.lock = s.lock ? Math.min(300, s.lock * 2) : 20; s.noDown = s.t + s.lock; s.ceil = Infinity; s.badN = 0; s.last = s.t; return Math.min(cap, c.pr); }
    s.lock = 0; // it helped
  }
  if (s.badN >= 2 && s.t - s.last >= 2.25 && pr > MIN && s.t >= s.noDown && s.t >= s.quiet) {
    const np = Math.max(MIN, snap(pr - DOWN));
    s.last = s.t; s.badN = 0; s.goodN = 0; s.holdUp = s.t + 20; s.ceil = pr; s.ceilUntil = s.t + 60;
    s.check = { at: s.t + WINDOW * 3 - 1e-9, from: s.t + 0.5, rate, pr, m: 0, n: 0 };
    return np;
  }
  if (s.goodN >= 8 && s.t - s.last >= 6 && s.t >= s.holdUp && pr < cap) {
    const top = s.t < s.ceilUntil ? s.ceil - 0.1 : cap, np = Math.min(cap, top, snap(pr + UP));
    if (np > pr) { s.last = s.t; s.goodN = 0; return np; }
  }
  return pr;
}

export const STUCK = 8; // windows (6 s)
export const stuck = s => s.stuckN >= STUCK;

// after the game lowers its quality preset: start fresh, let resolution climb back as room appears, and give the new
// preset 10 s before it can be judged stuck again
export function relieve(s) {
  s.stuckN = 0; s.severeN = 0; s.slowN = 0; s.slowT = 0; s.badN = 0; s.goodN = 0; s.check = null; s.lock = 0; s.noDown = 0; s.ceil = Infinity; s.holdUp = 0;
  s.quiet = s.t + 5; s.stuckHold = s.t + 10;
}
