// node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import * as HL from '../src/heli.js';

const fresh = (o = {}) => ({ vx: 0, vy: 0, vz: 0, th: 0, w: 0, rpm: 0, pitch: 0, roll: 0, dead: false, ...o });
const run = (s, inp, secs, dt = 1 / 60) => { for (let t = 0; t < secs; t += dt) HL.fly(s, inp, dt); return s; };

test('the rotor has to spool up before it lifts', () => {
  const s = fresh();
  run(s, { on: true, lift: 1 }, 1);
  assert.ok(s.rpm > .3 && s.rpm < HL.H.LIFT, `rpm ${s.rpm}`);
  assert.ok(s.vy <= 0, 'no lift yet');
  run(s, { on: true, lift: 1 }, 4);
  assert.equal(s.rpm, 1);
  assert.ok(s.vy > HL.H.CLIMB * .9, `climbing at ${s.vy}`);
});

test('let go and it settles into a hover', () => {
  const s = fresh({ rpm: 1, vy: 8, vx: 0, vz: 30 });
  run(s, { on: true }, 12);
  assert.ok(Math.abs(s.vy) < .1, `vy ${s.vy}`);
  assert.ok(Math.hypot(s.vx, s.vz) < 1, `still moving ${Math.hypot(s.vx, s.vz)}`);
});

test('flat out it reaches top speed along the nose and never passes it', () => {
  const s = fresh({ rpm: 1, th: Math.PI / 2 }); // nose along +x
  let top = 0;
  for (let t = 0; t < 30; t += 1 / 60) { HL.fly(s, { on: true, fwd: 1 }, 1 / 60); top = Math.max(top, Math.hypot(s.vx, s.vz)); }
  assert.ok(top <= HL.H.MAX + 1e-9);
  assert.ok(top > HL.H.MAX * .85, `top ${top}`);
  assert.ok(s.vx > 0 && Math.abs(s.vz) < 1e-6, 'flies the way the nose points');
  assert.ok(s.pitch > 0, 'nose down');
});

test('pulling back brakes, then flies backwards slowly', () => {
  const s = fresh({ rpm: 1, vz: 30 });
  run(s, { on: true, fwd: -1 }, 1.5);
  assert.ok(s.vz < 10, `vz ${s.vz}`);
  run(s, { on: true, fwd: -1 }, 6);
  assert.ok(s.vz < 0 && s.vz >= -HL.H.BACK - 1e-9, `vz ${s.vz}`);
});

test('turning left turns the nose the same way the cars do, and only once it can fly', () => {
  const g = fresh();
  run(g, { on: false, turn: 1 }, 2);
  assert.equal(g.th, 0);
  const s = fresh({ rpm: 1 });
  run(s, { on: true, turn: 1 }, 1);
  assert.ok(s.th > .8 && s.th < HL.H.YAW, `th ${s.th}`);
});

test('a turn carries your speed round with the nose (no sliding sideways for long)', () => {
  const s = fresh({ rpm: 1, vz: 30 });
  run(s, { on: true, fwd: 1, turn: 1 }, 1.08); // about a quarter turn
  const fwd = s.vx * Math.sin(s.th) + s.vz * Math.cos(s.th), side = s.vx * Math.cos(s.th) - s.vz * Math.sin(s.th);
  assert.ok(fwd > 25, `fwd ${fwd}`);
  assert.ok(Math.abs(side) < 3, `side ${side}`);
  assert.ok(s.roll !== 0, 'banks into the turn');
});

test('with the engine off or dead it falls', () => {
  const s = fresh({ rpm: 1, dead: true });
  run(s, { on: true, lift: 1 }, 1);
  assert.ok(s.vy < -5, `vy ${s.vy}`);
  const off = fresh({ rpm: 1 });
  run(off, { on: false }, 3);
  assert.ok(off.rpm < .4);
  assert.ok(off.vy < -1, `vy ${off.vy}`);
  const long = run(fresh({ dead: true }), {}, 20);
  assert.equal(long.vy, -45);
});

test('the ceiling stops the climb', () => {
  const s = fresh({ vy: 5 });
  assert.equal(HL.ceiling(s, HL.H.CEIL + 3), HL.H.CEIL);
  assert.equal(s.vy, 0);
  const t = fresh({ vy: 5 });
  assert.equal(HL.ceiling(t, 100), 100);
  assert.equal(t.vy, 5);
});

test('landings: gentle is free, firm costs, too fast is a crash', () => {
  assert.deepEqual(HL.touchdown(-2, 3), { kind: 'soft', dmg: 0 });
  assert.deepEqual(HL.touchdown(3, 0), { kind: 'soft', dmg: 0 }, 'going up is not a landing problem');
  const hard = HL.touchdown(-7, 10);
  assert.equal(hard.kind, 'hard');
  assert.ok(hard.dmg > 0 && hard.dmg < 60, `dmg ${hard.dmg}`);
  assert.ok(HL.touchdown(-9, 4).dmg > HL.touchdown(-6, 4).dmg, 'harder hurts more');
  assert.equal(HL.touchdown(-14, 0).kind, 'crash');
  assert.equal(HL.touchdown(-3, 30).kind, 'crash');
  assert.equal(HL.touchdown(-14, 0).dmg, Infinity);
});

test('walls: a nudge is free, a fast hit brings it down', () => {
  assert.equal(HL.wallHit(2), 0);
  assert.ok(HL.wallHit(10) > 0 && HL.wallHit(10) < HL.wallHit(18));
  assert.equal(HL.wallHit(25), Infinity);
});

test('pads: the closest one in range, and the list of pads you have landed on', () => {
  const P = [{ id: 'a', x: 0, z: 0 }, { id: 'b', x: 30, z: 0 }];
  assert.equal(HL.padAt(P, 3, 4).id, 'a');
  assert.equal(HL.padAt(P, 26, 0).id, 'b');
  assert.equal(HL.padAt(P, 15, 20), null);
  assert.deepEqual(HL.markPad(undefined, 'a'), ['a']);
  assert.deepEqual(HL.markPad(['a'], 'b'), ['a', 'b']);
  const L = ['a', 'b']; assert.deepEqual(HL.markPad(L, 'a'), ['a', 'b']); assert.notEqual(HL.markPad(L, 'a'), L);
});

test('every pad is real data with a known fleet', () => {
  const ids = new Set();
  for (const p of HL.PADS) {
    assert.ok(!ids.has(p.id)); ids.add(p.id);
    assert.ok(p.lat > 43.5 && p.lat < 43.9 && p.lon > -79.7 && p.lon < -79.1, p.id);
    assert.ok(['ground', 'roof'].includes(p.kind));
    assert.ok(HL.TYPES[p.fleet] && p.n >= 1);
  }
});

test('the police take to the air sooner when you do', () => {
  assert.ok(HL.policeHeliFrom(true) < HL.policeHeliFrom(false));
  assert.ok(HL.marksmanFrom(true) < HL.marksmanFrom(false));
  assert.ok(HL.chopperSight(true) > HL.chopperSight(false));
  assert.ok(HL.marksmanRange(true) > HL.marksmanRange(false));
  assert.equal(HL.chopperHold(false, 0).alt, 58);
  assert.equal(HL.chopperHold(true, 200).alt, 209);
  assert.equal(HL.chopperHold(true, 5).alt, 30, 'never skims the street');
  assert.ok(HL.airborne(10, 0) && !HL.airborne(1, 0) && !HL.airborne(91, 90));
});

test('holding sink all the way down lands softly: it eases off near the ground', () => {
  const s = fresh({ rpm: 1 }); let y = 60, hit = null;
  for (let t = 0; t < 60 && hit === null; t += 1 / 60) { HL.fly(s, { on: true, lift: -1, agl: y }, 1 / 60); y += s.vy / 60; if (y <= 0) hit = s.vy; }
  assert.ok(hit !== null, 'reached the ground');
  assert.equal(HL.touchdown(hit, 0).kind, 'soft', `vy at touchdown ${hit}`);
  const hi = fresh({ rpm: 1 }); run(hi, { on: true, lift: -1, agl: 200 }, 3);
  assert.ok(hi.vy < -HL.H.SINK * .9, 'full sink rate up high');
  const dive = fresh({ rpm: 1, vz: 40 }); // but coming in fast is still a crash
  assert.equal(HL.touchdown(-2, Math.hypot(dive.vx, dive.vz)).kind, 'crash');
});
