// Street races and stunt jumps. No page code here, so it can be unit-tested (node --test tests/). The page
// (src/game/31-races.js) turns these into start markers, rival cars, checkpoints and ramps.
//
// A race is a list of stops on real streets. A stop is either a corner, ['Street A', 'Street B'], or a point on one
// street, {on: 'Street', at: [x, z]}. The route between stops follows the street network, so the race goes where a
// driver actually would.

export const RACES = [
  { id: 'lakeshore', name: 'Lake Shore Line', area: 'Lake Shore Blvd', prize: 2500, top: 36, laps: 1,
    desc: 'Bathurst to Cherry Street under the Gardiner, flat out along the lake.',
    stops: [['Lake Shore Boulevard West', 'Bathurst Street'], { on: 'Lake Shore Boulevard West', at: [-300, 1150] }, ['Lake Shore Boulevard East', 'Cherry Street']] },
  { id: 'loop', name: 'Grange Park Loop', area: 'Spadina & College', prize: 3000, top: 30, laps: 2,
    desc: 'Two laps of Spadina, Queen, University and College. Watch the streetcar tracks.',
    stops: [['Spadina Avenue', 'College Street'], ['Spadina Avenue', 'Queen Street West'], ['University Avenue', 'Queen Street West'], ['University Avenue', 'College Street'], ['Spadina Avenue', 'College Street']] },
  { id: 'viaduct', name: 'Viaduct Dash', area: 'Bloor & Spadina', prize: 3500, top: 33, laps: 1,
    desc: 'Along Bloor, over the Prince Edward Viaduct and out the Danforth to Pape.',
    stops: [['Bloor Street West', 'Spadina Avenue'], ['Broadview Avenue', 'Danforth Avenue'], ['Danforth Avenue', 'Pape Avenue']] },
  { id: 'yonge', name: 'Yonge Street Drag', area: 'Yonge & Bloor', prize: 3500, top: 37, laps: 1,
    desc: 'Four kilometres straight up Yonge, Bloor to Eglinton. Whoever blinks loses.',
    stops: [['Yonge Street', 'Bloor Street East'], ['Yonge Street', 'Eglinton Avenue West']] },
  { id: 'eglinton', name: 'Midtown Mile', area: 'Yonge & Eglinton', prize: 4000, top: 35, laps: 1,
    desc: 'East along Eglinton past Bayview and Leslie, down into the valley and up to Don Mills.',
    stops: [['Yonge Street', 'Eglinton Avenue West'], ['Bayview Avenue', 'Eglinton Avenue East'], ['Leslie Street', 'Eglinton Avenue East'], ['Don Mills Road', 'Eglinton Avenue East']] },
  { id: 'dvp', name: 'Don Valley Run', area: 'Don Valley Parkway', prize: 5000, top: 42, laps: 1,
    desc: 'Up the Don Valley Parkway at night speeds. Six kilometres of curves and no lights.',
    stops: [{ on: 'Don Valley Parkway', at: [2850, -3163] }, { on: 'Don Valley Parkway', at: [5017, -4000] }, { on: 'Don Valley Parkway', at: [6388, -6313] }] },
  { id: 'h401', name: 'The 401', area: 'Highway 401', prize: 6000, top: 46, laps: 1,
    desc: 'The busiest highway in North America, Yonge to Don Mills in the express lanes.',
    stops: [{ on: 'Highway 401 Express', at: [700, -10600] }, { on: 'Highway 401 Express', at: [3000, -10500] }, { on: 'Highway 401 Express', at: [5600, -10300] }] },
];
export const race = id => RACES.find(r => r.id === id) || null;

export const BETS = [0, 500, 2000, 5000];
export const RIVALS = ['Kenji', 'Dani', 'Marco', 'Shay', 'Bash', 'Lex', 'Theo', 'Nia'];
export const CP_GAP = 160;     // metres between checkpoints
export const CP_RADIUS = 14;   // how close counts as through a checkpoint
const BRAKE = 9;               // m/s² a rival can slow down at

// --- the route

// map: {nodes: [{x,z,e:[edge ids]}], edges: [{a,b,n,ai,p:[[x,z]...]}]}. Returns a node index, or -1.
export function resolveStop(stop, map) {
  const on = name => { const s = new Set(); map.edges.forEach(e => { if (e.n === name && e.ai) { s.add(e.a); s.add(e.b); } }); return s; };
  if (Array.isArray(stop)) {
    const A = on(stop[0]), B = on(stop[1]);
    for (const i of A) if (B.has(i)) return i;
    return -1;
  }
  let best = -1, bd = Infinity;
  for (const i of on(stop.on)) { const n = map.nodes[i], d = Math.hypot(n.x - stop.at[0], n.z - stop.at[1]); if (d < bd) { bd = d; best = i; } }
  return best;
}

// node path -> a polyline that follows each street's real shape (the edge geometry between consecutive nodes)
export function pathLine(path, map) {
  const out = [];
  const push = q => { const l = out[out.length - 1]; if (!l || Math.hypot(q[0] - l[0], q[1] - l[1]) > .5) out.push([q[0], q[1]]); };
  for (let k = 0; k < path.length; k++) {
    const u = path[k], nu = map.nodes[u];
    if (k === 0) { push([nu.x, nu.z]); continue; }
    const v = path[k - 1];
    let e = null;
    for (const ei of nu.e) { const q = map.edges[ei]; if ((q.a === u && q.b === v) || (q.a === v && q.b === u)) { if (!e || (q.p || []).length < (e.p || []).length) e = q; } }
    const p = e && e.p && e.p.length ? (e.a === v ? e.p : e.p.slice().reverse()) : [[nu.x, nu.z]];
    for (const q of p) push(q);
    push([nu.x, nu.z]);
  }
  return out;
}

// polyline -> the track: cumulative distance, checkpoints every CP_GAP (the last one is the finish), and the speed a
// rival can take each point at (slow for corners, braking ahead of them)
export function buildTrack(pts, top, gap = CP_GAP) {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const len = cum[cum.length - 1];
  const cps = [];
  for (let s = gap; s < len - gap * .5; s += gap) cps.push(s);
  cps.push(len);
  // corner speed from the turn angle over ~20 m either side
  const vmax = pts.map((p, i) => {
    const a = pointBack(pts, cum, i, 20), b = pointAhead(pts, cum, i, 20);
    if (!a || !b) return top;
    const t1 = Math.atan2(p[0] - a[0], p[1] - a[1]), t2 = Math.atan2(b[0] - p[0], b[1] - p[1]);
    let d = Math.abs(t2 - t1); if (d > Math.PI) d = 2 * Math.PI - d;
    return Math.max(9, Math.min(top, top * (1 - d / 1.9)));
  });
  for (let i = vmax.length - 2; i >= 0; i--) vmax[i] = Math.min(vmax[i], Math.sqrt(vmax[i + 1] ** 2 + 2 * BRAKE * (cum[i + 1] - cum[i])));
  return { pts, cum, len, cps, vmax, top };
}
function pointBack(pts, cum, i, d) { for (let j = i - 1; j >= 0; j--) if (cum[i] - cum[j] >= d) return pts[j]; return i > 0 ? pts[0] : null; }
function pointAhead(pts, cum, i, d) { for (let j = i + 1; j < pts.length; j++) if (cum[j] - cum[i] >= d) return pts[j]; return i < pts.length - 1 ? pts[pts.length - 1] : null; }

// repeat a closed lap n times (the lap's first point is its last)
export function lapLine(pts, laps) {
  if (laps <= 1) return pts;
  const out = pts.slice();
  for (let k = 1; k < laps; k++) out.push(...pts.slice(1));
  return out;
}

// where on the track distance s is: position, heading and the index of the segment it's on
export function posAt(T, s) {
  s = Math.max(0, Math.min(T.len, s));
  let lo = 0, hi = T.cum.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (T.cum[m] <= s) lo = m; else hi = m; }
  const a = T.pts[lo], b = T.pts[hi] || a, L = (T.cum[hi] - T.cum[lo]) || 1, f = (s - T.cum[lo]) / L;
  return { x: a[0] + (b[0] - a[0]) * f, z: a[1] + (b[1] - a[1]) * f, th: Math.atan2(b[0] - a[0], b[1] - a[1]), i: lo };
}
// the speed a rival can do at s: the corner it's at, or less if it has to brake for the next one
export function speedAt(T, s) {
  const i = posAt(T, s).i, v = T.vmax[i] ?? T.top, j = Math.min(i + 1, T.vmax.length - 1);
  return Math.min(v, Math.sqrt(T.vmax[j] ** 2 + 2 * BRAKE * Math.max(0, T.cum[j] - s)));
}

// how far along you are: checkpoints passed, then how close you are to the next one
export function playerS(T, ci, distToNext) {
  const prev = ci > 0 ? T.cps[ci - 1] : 0, next = T.cps[Math.min(ci, T.cps.length - 1)];
  return Math.max(prev, next - Math.max(0, distToNext));
}

// a rival's target speed: the track's speed there, by skill, eased off when far ahead of you and pushed when far
// behind (so a race stays a race, but a clean drive still wins)
export function rivalTarget(T, s, skill, gap) {
  const band = Math.max(-.12, Math.min(.18, gap / 500 * .18)); // gap = rival ahead of you (m)
  return speedAt(T, s) * skill * (1 - band);
}

// your place: 1 + rivals ahead of you (a rival who's finished is ahead; a wrecked one isn't)
export function placeOf(me, rivals) {
  return 1 + rivals.filter(r => !r.out && (r.fin || r.s > me)).length;
}

// what you get back from your bet: three times it for a win, your money back for second, nothing otherwise. The
// prize is paid on top the first time you win each race.
export function payout(bet, place, firstWin, prize) {
  const back = place === 1 ? bet * 3 : place === 2 ? bet : 0;
  return { back, prize: place === 1 && firstWin ? prize : 0, total: back + (place === 1 && firstWin ? prize : 0) };
}

export const ord = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
export const clock = t => { t = Math.max(0, t); const m = Math.floor(t / 60), s = t - m * 60; return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`; };

// --- stunt jumps: ramps at the start of long, straight streets, spread around the city

export const JUMP_N = 10;
export const JUMP_SPEED = 20;     // m/s (72 km/h) to clear a ramp
export const JUMP_PAY = 500;

// how straight a polyline is: the straight-line distance over its length (1 = dead straight)
export function straightness(p) {
  if (!p || p.length < 2) return 0;
  let L = 0; for (let i = 1; i < p.length; i++) L += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
  return L ? Math.hypot(p[p.length - 1][0] - p[0][0], p[p.length - 1][1] - p[0][1]) / L : 0;
}

// picks JUMP_N ramp spots, working out from `centre`: long straight drivable streets (no streetcar tracks or highways), inside the box, at least
// `spread` metres apart. Each ramp sits `at` metres in from the street's start, facing along it, with `run` metres of
// straight road behind it to build up speed. Same map, same spots.
export function pickJumps(map, { box, centre = [0, 0], spread = 1000, n = JUMP_N, minLen = 180, ok = () => true } = {}) {
  const cand = [];
  map.edges.forEach((e, i) => {
    const p = e.p; if (!e.ai || e.tram || !p || p.length < 2 || !e.n) return;
    if (/Highway|Parkway|Expressway|Gardiner|Allen Road/.test(e.n)) return;
    const L = e.len ?? 0; if (L < minLen || straightness(p) < .995) return;
    const mid = p[Math.floor(p.length / 2)];
    if (box && (mid[0] < box.x0 || mid[0] > box.x1 || mid[1] < box.z0 || mid[1] > box.z1)) return;
    cand.push({ i, e, L, d: Math.hypot(mid[0] - centre[0], mid[1] - centre[1]) });
  });
  cand.sort((a, b) => a.d - b.d || a.i - b.i); // nearest the centre first, so most are where you spend your time
  const out = [];
  for (const c of cand) {
    const p = c.e.p, a = p[0], b = p[p.length - 1], th = Math.atan2(b[0] - a[0], b[1] - a[1]);
    const at = Math.min(c.L * .45, 120), x = a[0] + Math.sin(th) * at, z = a[1] + Math.cos(th) * at;
    if (out.some(o => Math.hypot(o.x - x, o.z - z) < spread)) continue;
    if (!ok(x, z, th)) continue;
    out.push({ id: `j${c.i}`, street: c.e.n, x, z, th, run: at, land: c.L - at });
    if (out.length >= n) break;
  }
  return out;
}

// a jump counts if you flew far enough and came down the right way up
export function jumpLanded({ dist, pitch = 0, roll = 0 }, need = 22) {
  return dist >= need && Math.abs(pitch) < .6 && Math.abs(roll) < .6;
}
