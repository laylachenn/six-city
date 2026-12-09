// Fixes to the building parts (map.vols) that only depend on the map: worked out once by tools/build-map.mjs and kept in the map
// as map.fix, so the page only applies them (src/game/04-world.js); a map without map.fix has them worked out at load. No page
// code, so tools/build-map.mjs runs it in node and it's unit-tested (node --test tests/).
//
//  · floating parts: OpenStreetMap often maps a tower as 3D parts that start above the ground (min_height) without mapping the
//    floors underneath, and the outline that would have filled them in is dropped. Those parts hung in the air as a few loose
//    walls. Any raised part with nothing at all under it is stood on the ground (and made solid), unless it is a bridge / canopy
//    or a street runs under it. Archways, skyways and real overhangs stay up; addVol gives them an underside.
//  · tower bases: the base under a tower (70 m+) must stream with the tower: towers stay loaded out to ~4.6 km but ordinary
//    tiles drop at ~1.65 km, which left distant towers hovering over the gap where their podium used to be
//  · shared walls: OSM maps a complex as an outline (or podium) plus parts drawn right on its edge, e.g. the Sheraton Centre's
//    146 m tower stands on the 20 m podium's Queen St edge. Two walls in the same plane z-fight and flash as the camera moves.
//    The lower of the two is pulled 10 cm inward so the taller wall is always in front.
//
// fix: { ground: [part index, in order], tb: [part index], inset: [part index, level, ...] }

const { abs, min, max, floor, hypot } = Math;
// as in src/game/04-world.js (flat keeps 32-bit floats, so the tests give the same answers)
const flat = p => { const a = new Float32Array(p.length * 2); p.forEach((q, i) => { a[i * 2] = q[0]; a[i * 2 + 1] = q[1]; }); return a; };
function inPoly(px, pz, p) { let c = false; const n = p.length >> 1; for (let i = 0, j = n - 1; i < n; j = i++) { const ax = p[i * 2], az = p[i * 2 + 1], bx = p[j * 2], bz = p[j * 2 + 1]; if ((az > pz) !== (bz > pz) && px < (bx - ax) * (pz - az) / (bz - az) + ax) c = !c; } return c; }
const sgn = p => { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], c = p[(i + 1) % p.length]; s += a[0] * c[1] - c[0] * a[1]; } return s; };
const bbox = p => { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const q of p) { x0 = min(x0, q[0]); x1 = max(x1, q[0]); z0 = min(z0, q[1]); z1 = max(z1, q[1]); } return [x0, x1, z0, z1]; };

// an outline moved d metres inward along its corners' bisectors
export function inset(p, d) {
  const n = p.length, s = sgn(p) > 0 ? 1 : -1, N = [];
  for (let i = 0; i < n; i++) { const a = p[i], c = p[(i + 1) % n], L = hypot(c[0] - a[0], c[1] - a[1]) || 1; N.push([-s * (c[1] - a[1]) / L, s * (c[0] - a[0]) / L]); }
  return p.map((q, i) => { const n1 = N[(i + n - 1) % n], n2 = N[i], dt = n1[0] * n2[0] + n1[1] * n2[1], k = dt > -.6 ? d / (1 + dt) : d; return [q[0] + (n1[0] + n2[0]) * k, q[1] + (n1[1] + n2[1]) * k]; });
}

// the fixes for this map (leaves the map as it is)
export function findFixes(map) {
  // a working copy of each part: grounding changes b, which the later steps see
  const V = map.vols.map((v, i) => ({ p: v.p, b: v.b, h: v.h, k: v.k, f: v.f, skip: v.skip, i })), EDGES = map.edges;
  const fix = { ground: [], tb: [], inset: [] };
  const GS = 50, G = new Map(), gk = (i, j) => i + ',' + j;
  V.forEach(v => { const [x0, x1, z0, z1] = v._bb = bbox(v.p); v._f = flat(v.p); for (let i = floor(x0 / GS); i <= floor(x1 / GS); i++) for (let j = floor(z0 / GS); j <= floor(z1 / GS); j++) { const k = gk(i, j); let L = G.get(k); if (!L) G.set(k, L = []); L.push(v); } });
  // a street runs under it when the street's centre line passes through the footprint (same test the map builder uses for archways)
  const RG = new Map(), RK = 40; for (const e of EDGES) for (let k = 1; k < e.p.length; k++) { const a = e.p[k - 1], b = e.p[k], L = hypot(b[0] - a[0], b[1] - a[1]);
    for (let d = 0; d <= L; d += 2.5) { const x = a[0] + (b[0] - a[0]) * d / (L || 1), z = a[1] + (b[1] - a[1]) * d / (L || 1), kk = gk(floor(x / RK), floor(z / RK)); let Q = RG.get(kk); if (!Q) RG.set(kk, Q = []); Q.push(x, z); } }
  const roadHits = v => { const [x0, x1, z0, z1] = bbox(v.p); let n = 0; for (let i = floor(x0 / RK); i <= floor(x1 / RK); i++) for (let j = floor(z0 / RK); j <= floor(z1 / RK); j++) { const Q = RG.get(gk(i, j)); if (Q) for (let k = 0; k < Q.length; k += 2) if (inPoly(Q[k], Q[k + 1], v._f)) n++; } return n; };
  // floating parts
  for (const v of V.filter(v => v.b > 2 && v.k !== 'bridge' && v.k !== 'roof' && v.k !== 'carport').sort((a, b) => a.b - b.b)) {
    const n = v.p.length; let cx = 0, cz = 0; for (const q of v.p) { cx += q[0]; cz += q[1]; } cx /= n; cz /= n;
    const pts = [[cx, cz], ...v.p.map(q => [q[0] * .8 + cx * .2, q[1] * .8 + cz * .2])].filter(q => inPoly(q[0], q[1], v._f)); if (!pts.length) continue;
    if (roadHits(v) >= 2) continue;
    let sup = 0; for (const [x, z] of pts) if ((G.get(gk(floor(x / GS), floor(z / GS))) || []).some(u => u !== v && u.b < v.b - .5 && inPoly(x, z, u._f))) sup++;
    if (sup / pts.length >= .5) continue;
    v.b = 0; fix.ground.push(v.i);
  }
  // tower bases
  for (const v of V) { if (v.h < 70 || v.b <= 2) continue; const [x0, x1, z0, z1] = bbox(v.p), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    for (const [x, z] of [[cx, cz], ...v.p.map(q => [q[0] * .8 + cx * .2, q[1] * .8 + cz * .2])]) for (const u of G.get(gk(floor(x / GS), floor(z / GS))) || []) if (u !== v && u.h < 70 && u.b < v.b && inPoly(x, z, u._f) && !u.tb) { u.tb = 1; fix.tb.push(u.i); } }
  // shared walls: walls with (tx,tz) = edge direction and o = which side faces out (polygon winding)
  const wallsOf = v => { const p = v.p, n = p.length, o = sgn(p) > 0 ? 1 : -1, W = []; for (let i = 0; i < n; i++) { const a = p[i], c = p[(i + 1) % n], L = hypot(c[0] - a[0], c[1] - a[1]); if (L >= .5) W.push({ a, c, L, tx: (c[0] - a[0]) / L, tz: (c[1] - a[1]) / L, o }); } return W; };
  const shared = (A, B) => { const WA = A._w || (A._w = wallsOf(A)), WB = B._w || (B._w = wallsOf(B));
    for (const a of WA) for (const b of WB) { const dot = a.tx * b.tx + a.tz * b.tz;
      if (abs(dot) < .9998 || dot * a.o * b.o < 0) continue;                 // parallel, and facing the same way (back-to-back walls are hidden)
      const d1 = (b.a[0] - a.a[0]) * -a.tz + (b.a[1] - a.a[1]) * a.tx, d2 = (b.c[0] - a.a[0]) * -a.tz + (b.c[1] - a.a[1]) * a.tx; if (abs(d1) > .08 || abs(d2) > .08) continue; // same line
      const s1 = (b.a[0] - a.a[0]) * a.tx + (b.a[1] - a.a[1]) * a.tz, s2 = (b.c[0] - a.a[0]) * a.tx + (b.c[1] - a.a[1]) * a.tz;
      if (min(a.L, max(s1, s2)) - max(0, min(s1, s2)) >= .5) return true; } return false; };
  const seen = new Set(), over = new Map(); V.forEach(v => { v._a = abs(sgn(v.p)); });
  const lower = (A, B) => A.h < B.h || (A.h === B.h && (A._a < B._a || (A._a === B._a && A.i < B.i)));
  for (const L of G.values()) for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) { const A = L[i], B = L[j]; if (A.skip || B.skip) continue;
    const a = A._bb, b = B._bb; if (a[0] > b[1] + .1 || b[0] > a[1] + .1 || a[2] > b[3] + .1 || b[2] > a[3] + .1) continue; // footprints nowhere near touching can't share a wall
    const k = A.i < B.i ? A.i * 1e6 + B.i : B.i * 1e6 + A.i; if (seen.has(k)) continue; seen.add(k);
    if (min(A.h, B.h) - max(A.b, B.b) < .5 || !shared(A, B)) continue;
    const [lo, hi] = lower(A, B) ? [A, B] : [B, A]; let q = over.get(lo); if (!q) over.set(lo, q = []); q.push(hi); }
  // a part under a part that was itself pulled in goes 10 cm further, so podium-under-tower-under-... never lines up again
  const lvl = new Map(); for (const v of [...over.keys()].sort((a, b) => lower(a, b) ? 1 : -1)) { let m = 0; for (const u of over.get(v)) m = max(m, lvl.get(u) || 0); lvl.set(v, m + 1); }
  for (const [v, l] of lvl) fix.inset.push(v.i, l);
  return fix;
}

// make the fixes: grounded parts stand on the ground and are solid, tower bases stream with their towers, shared walls are pulled in
export function applyFixes(map, fix) {
  const V = map.vols;
  for (const i of fix.ground) { const v = V[i]; v.b = 0; if (!v.f) map.solids.push({ p: v.p, h: v.h, n: v.n }); }
  for (const i of fix.tb) V[i].tb = 1;
  for (let k = 0; k < fix.inset.length; k += 2) { const v = V[fix.inset[k]]; v.p = inset(v.p, .1 * fix.inset[k + 1]); }
}
