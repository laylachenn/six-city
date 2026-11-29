// Parachutes and BASE jumps: the fall, the canopy, how a landing is judged, how close to the target you came and the
// real towers you can jump from. No page code here, so it can be unit-tested (node --test tests/). The page
// (src/game/35-chute.js) takes you up the towers, draws the canopy and the targets and lands you.
//
// Freefall: W tracks forward (faster across the ground, a little slower down), S spreads out to stop tracking, A/D
// turn. Space pulls the chute; it takes a moment to open. Under the canopy W dives (faster, sinks more), S brakes
// (slow, floaty) and A/D steer; hard turns sink you faster. Hit the ground in freefall and it's over.

export const C = {
  G: 9.8,
  TERM: 54,       // m/s, terminal speed falling belly-down
  TERM_TRACK: 47, // m/s, terminal speed while tracking (you fly a little)
  TRACK: 17,      // m/s across the ground, tracking flat out
  TRESP: .7,      // per second, how fast your speed across the ground follows
  FTURN: 1.7,     // rad/s turning in freefall
  OPEN: 1.4,      // s for the canopy to open
  AIR: 10,        // m/s canopy forward speed, hands off
  AIR_FAST: 13.5, // m/s diving (W)
  AIR_SLOW: 3.6,  // m/s on the brakes (S)
  SINK: 4.1,      // m/s down under the canopy
  SINK_FAST: 6.6,
  SINK_SLOW: 2.8,
  CTURN: 1,       // rad/s steering under the canopy
  TURN_SINK: 2.2, // extra m/s down in a full turn
  CRESP: 1.6,     // per second, how fast the canopy settles to what you ask of it
  BAIL: 25,       // m above whatever is under you, the lowest you can bail out of a helicopter
  PULL: 4,        // s from the ground in freefall: the "pull now" warning
};

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const toward = (v, t, k) => v + (t - v) * Math.min(1, k);

// a new fall. o: { vx, vy, vz, th } (th: heading, you face along (sin th, cos th))
export const jumpState = (o = {}) => ({ mode: 'free', vx: 0, vy: 0, vz: 0, th: 0, w: 0, open: 0, roll: 0, t: 0, ...o });

// pull the chute. Only from freefall; returns whether it started opening
export function deploy(s) {
  if (s.mode !== 'free') return false;
  s.mode = 'opening'; s.open = 0; return true;
}

// one step of the fall. inp: { fwd: -1..1, turn: -1..1 (positive turns left, like the cars) }. Changes s in place.
export function fall(s, inp, dt) {
  const fwd = clamp(inp.fwd || 0, -1, 1), turn = clamp(inp.turn || 0, -1, 1);
  s.t += dt;
  if (s.mode === 'opening') { s.open = Math.min(1, s.open + dt / C.OPEN); if (s.open >= 1) s.mode = 'canopy'; }
  const canopy = s.mode === 'canopy' || (s.mode === 'opening' && s.open > .35);
  s.w = toward(s.w, turn * (canopy ? C.CTURN : C.FTURN), dt * (canopy ? C.CRESP * 1.5 : 5));
  s.th += s.w * dt;
  const fx = Math.sin(s.th), fz = Math.cos(s.th);
  let f = s.vx * fx + s.vz * fz, side = s.vx * fz - s.vz * fx;
  if (!canopy) {
    // freefall: tracking speeds you across the ground, spreading out stops you
    const want = fwd > 0 ? C.TRACK * fwd : 0;
    f = toward(f, want, dt * (fwd < 0 ? C.TRESP * 2.5 : C.TRESP));
    side *= Math.exp(-dt * 1.2);
    const term = fwd > 0 ? C.TERM + (C.TERM_TRACK - C.TERM) * fwd : C.TERM;
    s.vy -= C.G * dt;
    if (s.vy < 0) s.vy += C.G * Math.min(1.5, (s.vy / term) ** 2) * dt; // drag holds you at terminal speed
    if (s.mode === 'opening') s.vy = toward(s.vy, s.vy * .97, dt * 2); // lines paying out: a little drag already
  } else {
    // under the canopy: forward speed and sink follow the toggles, turns cost height
    const air = fwd > 0 ? C.AIR + (C.AIR_FAST - C.AIR) * fwd : C.AIR + (C.AIR_SLOW - C.AIR) * -fwd;
    const sink = (fwd > 0 ? C.SINK + (C.SINK_FAST - C.SINK) * fwd : C.SINK + (C.SINK_SLOW - C.SINK) * -fwd) + Math.abs(s.w) / C.CTURN * C.TURN_SINK;
    const k = s.mode === 'opening' ? 4 : C.CRESP; // the opening shock takes the speed off fast
    f = toward(f, air, dt * k);
    side *= Math.exp(-dt * 2.5);
    s.vy = toward(s.vy, -sink, dt * k * (s.vy < -sink ? 1.6 : 1));
  }
  s.vy = Math.max(s.vy, -70);
  const nx = Math.sin(s.th), nz = Math.cos(s.th);
  s.vx = nx * f + nz * side; s.vz = nz * f - nx * side;
  s.roll = toward(s.roll, clamp(-s.w * (canopy ? .45 : .3), -.5, .5), dt * 4);
  return s;
}

// is the canopy holding you up yet? (most of the way open counts)
export const flying = s => s.mode === 'canopy' || (s.mode === 'opening' && s.open > .7);

// meeting the ground (or a roof). soft: you run it out. hard: it hurts. hurt: it hurts a lot. splat: you're done.
export function land(s) {
  const v = Math.max(0, -s.vy), hs = Math.hypot(s.vx, s.vz);
  if (flying(s)) {
    if (v <= 7.5 && hs <= 14.5) return { kind: 'soft', dmg: 0 };
    return { kind: 'hard', dmg: Math.round(Math.max(0, v - 7.5) * 6 + Math.max(0, hs - 14.5) * 2) };
  }
  if (v <= 7.5) return { kind: 'soft', dmg: 0 };
  if (v <= 13) return { kind: 'hard', dmg: Math.round((v - 7.5) * 4) };
  if (v <= 22) return { kind: 'hurt', dmg: Math.round(25 + (v - 13) * 6) };
  return { kind: 'splat', dmg: Infinity };
}

// flying into a wall: damage by how fast you were going across the ground
export function wallHit(speed) { return speed < 4 ? 0 : Math.round((speed - 4) * 3.5); }

// freefall warning: you'll hit the ground within C.PULL seconds at this speed
export function pullNow(s, agl) {
  if (s.mode !== 'free') return false;
  const v = Math.max(1, -s.vy);
  return agl / v < C.PULL;
}

// can you bail out of a helicopter this high up?
export const canBail = agl => agl >= C.BAIL;

// how close you landed to the centre of a target. Best first; anything further out than bronze is a miss.
export const RANKS = [
  { id: 'bull', name: 'BULLSEYE', r: 2.5, pay: 5000 },
  { id: 'gold', name: 'GOLD', r: 6, pay: 3000 },
  { id: 'silver', name: 'SILVER', r: 12, pay: 1800 },
  { id: 'bronze', name: 'BRONZE', r: 25, pay: 900 },
];
export const rank = dist => RANKS.find(r => dist <= r.r) || null;
const order = id => { const i = RANKS.findIndex(r => r.id === id); return i < 0 ? 99 : i; };
export const better = (a, b) => order(b) < order(a);

// the best rank so far at each jump, with this landing counted. Returns { best: new map, first: true if this jump had
// no rank before, improved: true if this beat it, pay: what this landing earns }. You're paid the first time you land
// on a target, and then the difference whenever you beat your best.
export function score(best, id, rk) {
  const was = best && typeof best === 'object' ? best : {}, prev = was[id], r = RANKS.find(q => q.id === rk);
  if (!r) return { best: { ...was }, first: false, improved: false, pay: 0 };
  if (prev && !better(prev, rk)) return { best: { ...was }, first: false, improved: false, pay: 0 };
  const paid = prev ? RANKS.find(q => q.id === prev).pay : 0;
  return { best: { ...was, [id]: rk }, first: !prev, improved: !!prev, pay: r.pay - paid };
}

// how many of these jumps have been landed on target, and how many dead centre
export function totals(best, ids) {
  const b = best && typeof best === 'object' ? best : {};
  return { done: ids.filter(id => b[id]).length, bulls: ids.filter(id => b[id] === 'bull').length, total: ids.length };
}

// the BASE jumps: real towers (by their name in the map data) and a real square or park below to aim for (map
// coordinates, metres). The CN Tower jump goes off the EdgeWalk, the ring around the top of the main pod (356 m),
// reached from the LookOut level inside; the rest go off the roof, reached by the service elevator at street level.
export const JUMPS = [
  { id: 'cn', name: 'CN Tower EdgeWalk', tower: 'CN Tower', edgewalk: 356, target: 'Roundhouse Park', at: [-530, 1084] },
  { id: 'obw', name: 'One Bloor West', tower: 'One Bloor West', target: 'Town Hall Square', at: [248, -2241] },
  { id: 'fcp', name: 'First Canadian Place', tower: 'First Canadian Place', target: 'Nathan Phillips Square', at: [-40, -96] },
  { id: 'scotia', name: 'Scotia Plaza', tower: 'Scotia Plaza', target: 'Berczy Park', at: [474, 602] },
  { id: 'aura', name: 'Aura', tower: 'Aura', target: 'Sankofa Square', at: [348, -370] },
  { id: 'tdct', name: 'TD Canada Trust Tower', tower: 'TD Canada Trust Tower', target: 'Maple Leaf Square', at: [-45, 1003] },
  { id: 'harbour', name: '88 Harbour Street', tower: '88 Harbour Street', target: 'Harbour Square Park', at: [137, 1403] },
  { id: 'canada', name: 'Canada House', tower: 'Canada House', target: 'Clarence Square', at: [-1056, 579] },
];

// where to stand on a roof to jump towards a target: the point on the outline furthest towards it, pulled in a
// little from the edge. poly: [[x,z],...]. Returns { x, z, th } (th faces the target).
export function ledgeOn(poly, tx, tz, inset = 1.2) {
  let cx = 0, cz = 0; for (const p of poly) { cx += p[0] / poly.length; cz += p[1] / poly.length; }
  const dx = tx - cx, dz = tz - cz, d = Math.hypot(dx, dz) || 1, ux = dx / d, uz = dz / d;
  // points along the outline; of those (nearly) furthest towards the target, the one closest to the line straight
  // at it, so a flat side facing the target gives its middle rather than a corner
  const pts = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    for (let k = 0; k < 8; k++) {
      const x = a[0] + (b[0] - a[0]) * k / 8, z = a[1] + (b[1] - a[1]) * k / 8;
      pts.push([x, z, (x - cx) * ux + (z - cz) * uz, Math.abs((x - cx) * uz - (z - cz) * ux)]);
    }
  }
  const far = Math.max(...pts.map(p => p[2]));
  let best = null;
  for (const p of pts) if (p[2] >= far - 1.5 && (!best || p[3] < best[3])) best = p;
  const ix = cx - best[0], iz = cz - best[1], il = Math.hypot(ix, iz) || 1;
  const x = best[0] + ix / il * inset, z = best[1] + iz / il * inset;
  return { x, z, th: Math.atan2(tx - x, tz - z) };
}
