// node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import * as CU from '../src/custody.js';

const own = (...slots) => [0, 1, 2, 3, 4, 5].map(i => i <= 1 || slots.includes(i));

test('you wake up at the closest place', () => {
  const L = [{ id: 'a', x: 0, z: 0 }, { id: 'b', x: 100, z: 0 }, { id: 'c', x: 0, z: -500 }];
  assert.equal(CU.nearest(L, 90, 10).id, 'b');
  assert.equal(CU.nearest(L, 10, -300).id, 'c');
  assert.equal(CU.nearest([], 0, 0), null);
});

test('every hospital and division has a unique id and a Toronto position', () => {
  for (const L of [CU.HOSPITALS, CU.STATIONS]) {
    assert.equal(new Set(L.map(p => p.id)).size, L.length);
    for (const p of L) { assert.ok(p.lat > 43.6 && p.lat < 43.8, p.name); assert.ok(p.lon > -79.45 && p.lon < -79.3, p.name); }
  }
});

test('knocked out: the ambulance co-pay, plus your pockets if it was in the street', () => {
  assert.deepEqual(CU.knockedOut({ cash: 1145, street: true }), { bill: 45, lost: 100, total: 145 });
  assert.deepEqual(CU.knockedOut({ cash: 1145, street: false }), { bill: 45, lost: 0, total: 45 });
  // broke: you can't owe more than you have, and nobody bothers with your last hundred
  assert.deepEqual(CU.knockedOut({ cash: 20 }), { bill: 20, lost: 0, total: 20 });
  assert.deepEqual(CU.knockedOut({ cash: 120 }), { bill: 45, lost: 0, total: 45 });
  // a fat wallet loses at most $2,500
  assert.equal(CU.knockedOut({ cash: 1e6 }).lost, 2500);
});

test('arrested: the fine follows your stars and never takes more than you have', () => {
  assert.equal(CU.arrested({ stars: 1, cash: 5000, own: own(), time: 12 }).fine, 100);
  assert.equal(CU.arrested({ stars: 4, cash: 5000, own: own(), time: 12 }).fine, 1000);
  assert.equal(CU.arrested({ stars: 6, cash: 300, own: own(), time: 12 }).fine, 300);
  assert.equal(CU.arrested({ stars: 0, cash: 5000, own: own(), time: 12 }).stars, 1); // caught at all counts as one
});

test('the police keep guns from 3 stars: the biggest one, then everything but the pistol', () => {
  assert.deepEqual(CU.seizeGuns(own(2, 3, 5), 2), []);
  assert.deepEqual(CU.seizeGuns(own(2, 3, 5), 3), [5]);
  assert.deepEqual(CU.seizeGuns(own(2), 4), [2]);
  assert.deepEqual(CU.seizeGuns(own(2, 3, 5), 5), [2, 3, 5]);
  assert.deepEqual(CU.seizeGuns(own(), 6), []); // pistol and fists stay with you
});

test('time away: a few hours in hospital, longer in a cell, overnight at 5 stars', () => {
  assert.equal(CU.hoursAway(false, 0, 14), 3);
  assert.equal(CU.hoursAway(true, 2, 14), 2);
  assert.equal(CU.hoursAway(true, 3, 14), 6);
  assert.equal((22 + CU.hoursAway(true, 5, 22)) % 24, 8); // caught at 10pm, out at 8am
  assert.equal((3 + CU.hoursAway(true, 6, 3)) % 24, 8); // caught at 3am: still at least 8 hours
  assert.ok(CU.hoursAway(true, 6, 3) >= 8);
  assert.ok(CU.hoursAway(true, 5, 8) >= 8); // caught at 8am: out the next morning
});

test('seized guns wait at the division, and the release fee is a quarter of the price', () => {
  let s = CU.addSeized({}, 'd52', [5]);
  s = CU.addSeized(s, 'd52', [2, 5]);
  s = CU.addSeized(s, 'd51', []);
  assert.deepEqual(s, { d52: [2, 5] });
  assert.equal(CU.releaseFee([2, 5]), 300 + 1875);
  // bought the rifle again at Bullet Barn: the desk stops holding it
  assert.deepEqual(CU.dropOwned({ d52: [2, 5], d14: [4] }, own(4, 5)), { d52: [2] });
});

test('the card spells out what it cost', () => {
  assert.deepEqual(CU.fateLines('ko', { bill: 45, lost: 0 }), ['Ambulance co-pay −$45 · OHIP covered the rest']);
  assert.equal(CU.fateLines('ko', { bill: 45, lost: 1200 })[1], 'Someone went through your pockets −$1,200');
  const a = CU.fateLines('arrest', { fine: 2000, seized: [2, 5], names: ['SMG', 'Sniper'], hours: 10 });
  assert.deepEqual(a, ['Fine −$2,000', 'Kept as evidence: SMG, Sniper · pick up at the front desk', 'Held overnight']);
  assert.deepEqual(CU.fateLines('arrest', { fine: 100, seized: [], hours: 2 }), ['Fine −$100', 'Held for 2 hours']);
});
