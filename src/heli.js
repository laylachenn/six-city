// Helicopters: the flight model, how a landing or a knock against a wall is judged, the real helipads they live on and
// how the police react to you in the air. No page code here, so it can be unit-tested (node --test tests/). The page
// (src/game/34-heli.js) draws the helicopters, flies the one you're in and lands you on roofs and pads.
//
// The flight model is arcade, not a simulator: W/S speed you up or slow you down along the nose, A/D turn the nose,
// Space climbs and Shift sinks. Let go of everything and it settles into a hover. The rotor has to spool up before it
// lifts and spools down after you get out. With the engine dead it simply falls.

export const H = {
  MAX: 46,      // m/s flat out (about 165 km/h)
  BACK: 9,      // m/s flying backwards
  ACC: 13,      // m/s² speeding up along the nose
  BRAKE: 17,    // m/s² slowing down when you pull back
  DRAG: .45,    // per second, how fast speed bleeds off with nothing pressed
  SLIP: 2.2,    // per second, how fast sideways drift dies away
  CLIMB: 11,    // m/s up
  SINK: 9,      // m/s down
  VACC: 3,      // per second, how quickly the climb rate follows the stick
  YAW: 1.45,    // rad/s turning
  YRESP: 6,     // per second, how quickly the turn follows the stick
  CEIL: 480,    // m, the highest it will go
  CUSHION: 2,   // m/s, the gentlest the sink gets right at the ground
  SPOOL: .42,   // rotor speed per second, spooling up (down is a bit slower)
  LIFT: .82,    // rotor speed it needs before it lifts off
  G: 9.8,
};

// the real helipads. kind: 'ground' (a pad at street level) or 'roof' (on top of the building). fleet: whose
// helicopters wait there: 'tour' (sightseeing helicopters at the island airport) or 'ornge' (Ontario's air ambulance)
export const PADS = [
  { id: 'ytz', name: 'Billy Bishop Airport', lat: 43.6283, lon: -79.3958, kind: 'ground', fleet: 'tour', n: 2 },
  { id: 'sickkids', name: 'SickKids helipad', lat: 43.6573, lon: -79.3874, kind: 'roof', fleet: 'ornge', n: 1 },
  { id: 'smh', name: "St. Michael's helipad", lat: 43.6534, lon: -79.3777, kind: 'roof', fleet: 'ornge', n: 1 },
  { id: 'sb', name: 'Sunnybrook helipad', lat: 43.7219, lon: -79.3757, kind: 'ground', fleet: 'ornge', n: 1 },
];

// the helicopter types. hp: how much it can take; heat: how hot it is to take one (an air ambulance is worse)
export const TYPES = {
  tour: { name: 'Tour Helicopter', L: 11.2, W: 2.6, hp: 100, heat: 1.1, body: 0xf2f2ef, stripe: 0x1f5fb0 },
  ornge: { name: 'Ornge Air Ambulance', L: 12.6, W: 2.9, hp: 120, heat: 1.6, body: 0xf47a20, stripe: 0xffffff },
};

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const toward = (v, t, k) => v + (t - v) * Math.min(1, k);

// one step of flight. s: { vx, vy, vz, th, w, rpm, pitch, roll, dead } (th: heading, the nose points along
// (sin th, cos th); w: turn rate). inp: { fwd: -1..1, turn: -1..1 (positive turns left, like the cars), lift: -1..1,
// on: engine running, agl: metres above whatever is under you }. Changes s in place and returns it.
// Close to the ground the sink rate eases off by itself (a cushion), so holding Shift all the way down lands softly.
export function fly(s, inp, dt) {
  const on = !!inp.on && !s.dead;
  s.rpm = clamp(s.rpm + (on ? H.SPOOL : -H.SPOOL * .6) * dt, 0, 1);
  const lf = clamp((s.rpm - H.LIFT) / (1 - H.LIFT), 0, 1); // how much of the rotor's lift you have
  const fx = Math.sin(s.th), fz = Math.cos(s.th);
  let f = s.vx * fx + s.vz * fz, side = s.vx * fz - s.vz * fx;
  // turning only bites once you can fly
  s.w = toward(s.w, on ? (inp.turn || 0) * H.YAW * lf : 0, dt * H.YRESP);
  s.th += s.w * dt;
  // along the nose
  const fwd = on ? (inp.fwd || 0) * lf : 0;
  if (fwd > 0) f += H.ACC * fwd * (1 - Math.max(0, f) / H.MAX) * dt;
  else if (fwd < 0) f = f > 0 ? Math.max(0, f + H.BRAKE * fwd * dt) : Math.max(-H.BACK, f + H.ACC * .5 * fwd * dt);
  if (fwd <= 0) f *= Math.exp(-dt * H.DRAG); // pushing on, the speed curve above is what tops you out
  side *= Math.exp(-dt * H.SLIP);
  const nx = Math.sin(s.th), nz = Math.cos(s.th);
  s.vx = nx * f + nz * side; s.vz = nz * f - nx * side;
  // up and down: the rotor holds you where you are; without it you fall
  if (s.dead) s.vy -= H.G * dt * (1 - s.rpm * .35); // a little autorotation, not much
  else if (lf <= 0) s.vy -= H.G * dt * (1 - s.rpm * .8);
  else {
    let want = (inp.lift || 0) > 0 ? H.CLIMB * inp.lift : (inp.lift || 0) < 0 ? H.SINK * inp.lift : 0;
    if (want < 0 && inp.agl !== undefined) want = Math.max(want, -(H.CUSHION + Math.max(0, inp.agl) * .7));
    s.vy = toward(s.vy, want * lf - (1 - lf) * 6, dt * H.VACC);
  }
  s.vy = Math.max(s.vy, -45);
  // how it looks: nose down when speeding up, a bank into turns
  s.pitch = toward(s.pitch || 0, clamp(fwd * .2 + f / H.MAX * .08, -.25, .3), dt * 3);
  s.roll = toward(s.roll || 0, clamp(-s.w * Math.hypot(s.vx, s.vz) * .016, -.45, .45), dt * 3);
  return s;
}

// keep under the ceiling: returns the height you're allowed and kills any climb at the top
export function ceiling(s, y) { if (y > H.CEIL) { if (s.vy > 0) s.vy = 0; return H.CEIL; } return y; }

// meeting the ground (or a roof). vy: vertical speed (negative going down), hs: horizontal speed.
// soft: no harm. hard: it takes damage. crash: it's done for.
export function touchdown(vy, hs) {
  const v = Math.max(0, -vy);
  if (v <= 4.5 && hs <= 8) return { kind: 'soft', dmg: 0 };
  if (v <= 10 && hs <= 18) return { kind: 'hard', dmg: Math.round((Math.max(0, v - 4.5) * 7 + Math.max(0, hs - 8) * 3) * 10) / 10 };
  return { kind: 'crash', dmg: Infinity };
}

// flying into a wall: damage by speed. A small knock is free; a rotor strike at speed brings it down.
export function wallHit(speed) {
  if (speed < 3) return 0;
  if (speed >= 22) return Infinity;
  return Math.round((speed - 3) * 4.5 * 10) / 10;
}

// close enough to a pad to count as landing on it
export function padAt(pads, x, z, r = 14) {
  let best = null, bd = r;
  for (const p of pads) { const d = Math.hypot(p.x - x, p.z - z); if (d <= bd) { bd = d; best = p; } }
  return best;
}

// the list of pads you've landed on, with this one added (no duplicates, original order kept)
export const markPad = (list, id) => (Array.isArray(list) ? (list.includes(id) ? list.slice() : [...list, id]) : [id]);

// the police in the air: once you're flying, the chopper comes sooner, sees further and its marksman fires sooner
export const POLICE = { heli: 4, heliFlying: 2, shoot: 5, shootFlying: 3, sight: 72, sightFlying: 120, range: 75, rangeFlying: 110 };
export const policeHeliFrom = flying => (flying ? POLICE.heliFlying : POLICE.heli);
export const marksmanFrom = flying => (flying ? POLICE.shootFlying : POLICE.shoot);
export const chopperSight = flying => (flying ? POLICE.sightFlying : POLICE.sight);
export const marksmanRange = flying => (flying ? POLICE.rangeFlying : POLICE.range);

// where the chopper wants to hold relative to you: above the towers when you're on the ground, a little above and
// off to the side when you're in the air with it
export function chopperHold(flying, playerY) {
  return flying ? { alt: Math.max(30, playerY + 9), top: 40, r: 30 } : { alt: 58, top: 24, r: 26 };
}

// more than this far above whatever is under you counts as flying
export const AIRBORNE = 2.5;
export const airborne = (y, surface) => y - surface > AIRBORNE;
