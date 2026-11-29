// node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import * as RC from '../src/races.js';

// a tiny street grid: Main St runs east (0,0)→(200,0)→(400,0), Side St runs north from (200,0) to (200,300)
const map = {
  nodes: [{ x: 0, z: 0, e: [0] }, { x: 200, z: 0, e: [0, 1, 2] }, { x: 400, z: 0, e: [1] }, { x: 200, z: 300, e: [2] }],
  edges: [
    { a: 0, b: 1, n: 'Main St', ai: 1, len: 200, p: [[0, 0], [100, 2], [200, 0]] },
    { a: 1, b: 2, n: 'Main St', ai: 1, len: 200, p: [[200, 0], [400, 0]] },
    { a: 3, b: 1, n: 'Side St', ai: 1, len: 300, p: [[200, 300], [200, 0]] },
  ],
};

test('every race has a name, a prize, a top speed and at least two stops', () => {
  const ids = new Set();
  for (const r of RC.RACES) {
    assert.ok(!ids.has(r.id)); ids.add(r.id);
    assert.ok(r.name && r.desc && r.prize > 0 && r.top > 20 && r.laps >= 1 && r.stops.length >= 2);
    if (r.laps > 1) assert.deepEqual(r.stops[0], r.stops[r.stops.length - 1]); // a lap ends where it starts
  }
  assert.equal(RC.race('nope'), null);
});

test('stops resolve to corners or the nearest point on a street', () => {
  assert.equal(RC.resolveStop(['Main St', 'Side St'], map), 1);
  assert.equal(RC.resolveStop(['Side St', 'Main St'], map), 1);
  assert.equal(RC.resolveStop(['Main St', 'Nowhere Rd'], map), -1);
  assert.equal(RC.resolveStop({ on: 'Main St', at: [390, 20] }, map), 2);
  assert.equal(RC.resolveStop({ on: 'Side St', at: [0, 400] }, map), 3);
});

test('the route follows each street\'s real shape, either way along it', () => {
  const L = RC.pathLine([0, 1, 3], map);
  assert.deepEqual(L, [[0, 0], [100, 2], [200, 0], [200, 300]]);
  const back = RC.pathLine([3, 1, 0], map);
  assert.deepEqual(back, [[200, 300], [200, 0], [100, 2], [0, 0]]);
});

test('the track: checkpoints every CP_GAP ending at the finish, and slow corners', () => {
  const T = RC.buildTrack([[0, 0], [0, 500], [500, 500]], 40);
  assert.equal(T.len, 1000);
  assert.equal(T.cps[T.cps.length - 1], 1000);
  for (let i = 1; i < T.cps.length; i++) assert.ok(T.cps[i] > T.cps[i - 1]);
  assert.ok(T.cps.length >= 5);
  // the 90° corner at (0,500) is slower than the straight, and the straight brakes into it
  assert.ok(T.vmax[1] < 25);
  assert.equal(T.vmax[0] <= 40, true);
  assert.ok(RC.speedAt(T, 100) > RC.speedAt(T, 499));
  // posAt walks along it
  const p = RC.posAt(T, 750);
  assert.deepEqual([Math.round(p.x), Math.round(p.z)], [250, 500]);
  assert.ok(Math.abs(p.th - Math.PI / 2) < 1e-9);
  assert.deepEqual([RC.posAt(T, -5).x, RC.posAt(T, 5000).x], [0, 500]);
});

test('laps repeat the loop without doubling the start point', () => {
  const loop = [[0, 0], [100, 0], [100, 100], [0, 0]];
  const two = RC.lapLine(loop, 2);
  assert.equal(two.length, 7);
  assert.deepEqual(two[3], [0, 0]);
  assert.deepEqual(RC.lapLine(loop, 1), loop);
});

test('place: rivals ahead or finished beat you, wrecked ones don\'t', () => {
  assert.equal(RC.placeOf(500, [{ s: 400 }, { s: 300 }, { s: 200 }]), 1);
  assert.equal(RC.placeOf(500, [{ s: 600 }, { s: 300 }, { s: 200 }]), 2);
  assert.equal(RC.placeOf(500, [{ s: 600, out: true }, { s: 900, fin: true }, { s: 200 }]), 2);
  assert.equal(RC.placeOf(1000, [{ s: 1000, fin: true }, { s: 999 }, { s: 10 }]), 2);
});

test('rivals ease off when far ahead and push when far behind, within limits', () => {
  const T = RC.buildTrack([[0, 0], [0, 2000]], 40);
  const even = RC.rivalTarget(T, 500, 1, 0), ahead = RC.rivalTarget(T, 500, 1, 400), behind = RC.rivalTarget(T, 500, 1, -400);
  assert.ok(ahead < even && behind > even);
  assert.ok(RC.rivalTarget(T, 500, 1, 99999) >= even * .8);
  assert.ok(RC.rivalTarget(T, 500, 1, -99999) <= even * 1.13);
});

test('payout: 3× for a win (plus the prize the first time), bet back for 2nd', () => {
  assert.deepEqual(RC.payout(1000, 1, true, 2500), { back: 3000, prize: 2500, total: 5500 });
  assert.deepEqual(RC.payout(1000, 1, false, 2500), { back: 3000, prize: 0, total: 3000 });
  assert.deepEqual(RC.payout(1000, 2, true, 2500), { back: 1000, prize: 0, total: 1000 });
  assert.equal(RC.payout(1000, 3, true, 2500).total, 0);
  assert.equal(RC.payout(0, 1, true, 2500).total, 2500);
});

test('ordinals and race clocks', () => {
  assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22].map(RC.ord), ['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd']);
  assert.equal(RC.clock(83.44), '1:23.4');
  assert.equal(RC.clock(5), '0:05.0');
  assert.equal(RC.clock(-1), '0:00.0');
});

test('stunt jumps go on long straight streets, spread out, never on highways or tracks', () => {
  const edges = [], nodes = [];
  const street = (n, x, z, len, extra = {}) => { const a = nodes.length; nodes.push({ x, z, e: [] }, { x, z: z + len, e: [] });
    edges.push({ a, b: a + 1, n, ai: 1, len, p: [[x, z], [x, z + len / 2], [x, z + len]], ...extra }); };
  street('A St', 0, 0, 300);
  street('B St', 100, 0, 300);            // too close to A St
  street('C St', 2000, 0, 300);
  street('Short St', 4000, 0, 100);       // too short
  street('Highway 9', 6000, 0, 900);
  street('Tram St', 8000, 0, 900, { tram: 1 });
  street('Bent St', 10000, 0, 400);
  edges[edges.length - 1].p = [[10000, 0], [10150, 200], [10000, 400]];
  const J = RC.pickJumps({ nodes, edges }, { spread: 1000 });
  assert.deepEqual(J.map(j => j.street).sort(), ['A St', 'C St']);
  for (const j of J) { assert.ok(j.run > 0 && j.land > 50); assert.ok(Math.abs(j.th) < 1e-9); }
  // same map, same spots
  assert.deepEqual(RC.pickJumps({ nodes, edges }, { spread: 1000 }), J);
  // a spot the page rejects is skipped
  assert.deepEqual(RC.pickJumps({ nodes, edges }, { spread: 1000, ok: x => x > 1000 }).map(j => j.street), ['C St']);
  assert.equal(RC.straightness([[0, 0], [0, 10]]), 1);
});

test('a jump lands if it flew far enough the right way up', () => {
  assert.equal(RC.jumpLanded({ dist: 30 }), true);
  assert.equal(RC.jumpLanded({ dist: 10 }), false);
  assert.equal(RC.jumpLanded({ dist: 30, roll: 1.2 }), false);
});
