// node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import * as CH from '../src/chute.js';

const run = (s, inp, secs, dt = 1 / 60) => { for (let t = 0; t < secs; t += dt) CH.fall(s, inp, dt); return s; };
const hs = s => Math.hypot(s.vx, s.vz);

test('freefall builds up to terminal speed and no further', () => {
  const s = run(CH.jumpState(), {}, 3);
  assert.ok(s.vy < -20 && s.vy > -30, `after 3 s ${s.vy}`);
  run(s, {}, 20);
  assert.ok(Math.abs(-s.vy - CH.C.TERM) < 1, `terminal ${s.vy}`);
});

test('tracking moves you across the ground the way you face, and slows the fall a little', () => {
  const s = run(CH.jumpState({ th: Math.PI / 2 }), { fwd: 1 }, 20);
  assert.ok(Math.abs(hs(s) - CH.C.TRACK) < .5, `track ${hs(s)}`);
  assert.ok(s.vx > 0 && Math.abs(s.vz) < 1e-6);
  assert.ok(-s.vy < CH.C.TERM - 3, `falls slower ${s.vy}`);
  run(s, { fwd: -1 }, 4);
  assert.ok(hs(s) < 2, `spreading out stops you ${hs(s)}`);
});

test('A turns left, D turns right', () => {
  const a = run(CH.jumpState(), { turn: 1 }, 1), d = run(CH.jumpState(), { turn: -1 }, 1);
  assert.ok(a.th > .5 && d.th < -.5);
});

test('the chute only pulls from freefall and takes a moment to open', () => {
  const s = run(CH.jumpState(), {}, 6);
  assert.equal(CH.deploy(s), true);
  assert.equal(CH.deploy(s), false, 'already pulled');
  assert.equal(s.mode, 'opening');
  run(s, {}, CH.C.OPEN * .5);
  assert.equal(s.mode, 'opening');
  assert.equal(CH.flying(s), false);
  run(s, {}, CH.C.OPEN);
  assert.equal(s.mode, 'canopy');
  assert.ok(CH.flying(s));
});

test('under the canopy you float down slowly and glide forward; W dives, S brakes, turns sink you faster', () => {
  const s = CH.jumpState({ th: 0 }); CH.deploy(s); run(s, {}, 10);
  assert.ok(Math.abs(-s.vy - CH.C.SINK) < .2, `sink ${s.vy}`);
  assert.ok(Math.abs(s.vz - CH.C.AIR) < .3, `glide ${s.vz}`);
  const dive = run({ ...s }, { fwd: 1 }, 8), brake = run({ ...s }, { fwd: -1 }, 8), turn = run({ ...s }, { turn: 1 }, 8);
  assert.ok(hs(dive) > CH.C.AIR + 3 && -dive.vy > CH.C.SINK + 1.5);
  assert.ok(hs(brake) < CH.C.AIR_SLOW + .5 && -brake.vy < CH.C.SINK - 1);
  assert.ok(-turn.vy > CH.C.SINK + 1.5, `turning sinks ${turn.vy}`);
  // a glide ratio worth steering: 2:1 at least, better on the brakes than diving through the air
  assert.ok(hs(s) / -s.vy > 1.8);
});

test('the opening shock takes you from terminal speed to a gentle sink within a few seconds', () => {
  const s = run(CH.jumpState(), {}, 15); CH.deploy(s); run(s, {}, CH.C.OPEN + 2.5);
  assert.ok(-s.vy < CH.C.SINK + 1, `still ${s.vy}`);
});

test('landings: under a canopy you walk away, in freefall you do not', () => {
  const canopy = o => ({ ...CH.jumpState(), mode: 'canopy', open: 1, ...o });
  assert.equal(CH.land(canopy({ vy: -4.4, vz: 9 })).kind, 'soft');
  const hard = CH.land(canopy({ vy: -10, vz: 9 }));
  assert.equal(hard.kind, 'hard'); assert.ok(hard.dmg > 0 && hard.dmg < 40);
  assert.equal(CH.land(CH.jumpState({ vy: -5 })).kind, 'soft', 'a little hop');
  assert.equal(CH.land(CH.jumpState({ vy: -11 })).kind, 'hard');
  assert.equal(CH.land(CH.jumpState({ vy: -18 })).kind, 'hurt');
  assert.ok(CH.land(CH.jumpState({ vy: -18 })).dmg < 100);
  assert.deepEqual(CH.land(CH.jumpState({ vy: -54 })), { kind: 'splat', dmg: Infinity });
  // pulled too late: the canopy is barely out
  assert.equal(CH.land({ ...CH.jumpState({ vy: -40 }), mode: 'opening', open: .3 }).kind, 'splat');
});

test('pull warning comes a few seconds before the ground, and only in freefall', () => {
  const s = CH.jumpState({ vy: -50 });
  assert.equal(CH.pullNow(s, 400), false);
  assert.equal(CH.pullNow(s, 150), true);
  CH.deploy(s); assert.equal(CH.pullNow(s, 150), false);
});

test('you need some height to bail out of a helicopter', () => {
  assert.equal(CH.canBail(10), false);
  assert.equal(CH.canBail(CH.C.BAIL), true);
});

test('walls hurt by speed across the ground', () => {
  assert.equal(CH.wallHit(2), 0);
  assert.ok(CH.wallHit(17) > CH.wallHit(9));
});

test('targets rank by distance from the centre', () => {
  assert.equal(CH.rank(1).id, 'bull');
  assert.equal(CH.rank(5).id, 'gold');
  assert.equal(CH.rank(10).id, 'silver');
  assert.equal(CH.rank(25).id, 'bronze');
  assert.equal(CH.rank(25.1), null);
  assert.ok(CH.better('silver', 'gold') && !CH.better('gold', 'silver') && !CH.better('gold', 'gold'));
});

test('pay: the first landing on a target pays its rank, beating your best pays the difference, the rest pays nothing', () => {
  let r = CH.score({}, 'cn', 'bronze');
  assert.deepEqual(r, { best: { cn: 'bronze' }, first: true, improved: false, pay: 900 });
  r = CH.score(r.best, 'cn', 'silver');
  assert.equal(r.improved, true); assert.equal(r.pay, 1800 - 900); assert.equal(r.best.cn, 'silver');
  const same = CH.score(r.best, 'cn', 'bronze');
  assert.equal(same.pay, 0); assert.equal(same.best.cn, 'silver');
  r = CH.score(r.best, 'cn', 'bull');
  assert.equal(r.pay, 5000 - 1800);
  // paid in total exactly the best rank
  assert.equal(900 + 900 + 3200, CH.RANKS[0].pay);
  // a miss changes nothing; a broken save doesn't throw
  assert.deepEqual(CH.score(r.best, 'fcp', null).best, r.best);
  assert.equal(CH.score(null, 'fcp', 'gold').pay, 3000);
});

test('totals count jumps landed on target and bullseyes', () => {
  const ids = CH.JUMPS.map(j => j.id);
  assert.deepEqual(CH.totals({ cn: 'bull', fcp: 'bronze', gone: 'gold' }, ids), { done: 2, bulls: 1, total: ids.length });
  assert.deepEqual(CH.totals(undefined, ids), { done: 0, bulls: 0, total: ids.length });
});

test('every jump has a unique id, a tower and a target', () => {
  const ids = new Set();
  for (const j of CH.JUMPS) {
    assert.ok(!ids.has(j.id), j.id); ids.add(j.id);
    assert.ok(j.name && j.tower && j.target && j.at.length === 2);
  }
  assert.ok(CH.JUMPS.length >= 6);
});

test('the ledge is on the side of the roof facing the target, inside the edge, facing it', () => {
  const sq = [[0, 0], [20, 0], [20, 20], [0, 20]];
  const l = CH.ledgeOn(sq, 10, 500);
  assert.ok(Math.abs(l.z - 18.8) < 1e-9 && l.x > 5 && l.x < 15, JSON.stringify(l));
  assert.ok(Math.abs(l.th) < .05, 'faces +z');
  const e = CH.ledgeOn(sq, 500, 10);
  assert.ok(e.x > 18 && e.x < 20);
});
