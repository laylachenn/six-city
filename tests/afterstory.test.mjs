// node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import * as AS from '../src/afterstory.js';

const seq = (...v) => { let i = 0; return () => v[i++ % v.length]; };

test('each giver has favours, and never the same one twice in a row', () => {
  for (const k of ['R', 'D', 'H']) {
    assert.ok(AS.FAVOURS[k].length >= 2);
    for (const f of AS.FAVOURS[k]) for (let i = 0; i < 20; i++) assert.notEqual(AS.pickFavour(k, f.id).id, f.id);
  }
  assert.equal(AS.pickFavour('X', null), null);
  // rnd() at the very top of its range still lands on a real favour
  assert.ok(AS.pickFavour('R', null, () => .99999));
});

test('favour pay grows with favours done, tops out at double, rounds to $50', () => {
  assert.equal(AS.favourPay(1200, 0), 1200);
  assert.ok(AS.favourPay(1200, 6) > 1200);
  assert.equal(AS.favourPay(1200, 12), 2400);
  assert.equal(AS.favourPay(1200, 99), 2400);
  for (let n = 0; n < 15; n++) assert.equal(AS.favourPay(3333, n) % 50, 0);
});

test('street events fit what you are doing', () => {
  assert.deepEqual(AS.eventsFor({ inCar: false, hasGun: false }), ['snatch']);
  assert.deepEqual(AS.eventsFor({ inCar: true, hasGun: false }), ['getaway']);
  assert.deepEqual(AS.eventsFor({ inCar: true, hasGun: true }), ['getaway', 'crew']);
  // the last kind is skipped when there's something else
  for (let i = 0; i < 10; i++) assert.equal(AS.pickEvent({ inCar: true, hasGun: true, last: 'getaway' }), 'crew');
  // unless it's the only thing on offer
  assert.equal(AS.pickEvent({ inCar: false, hasGun: false, last: 'snatch' }), 'snatch');
});

test('event pay and gaps stay in range', () => {
  for (const r of [0, .5, .9999]) {
    const g = AS.eventGap(() => r); assert.ok(g >= AS.EVENT_GAP[0] && g <= AS.EVENT_GAP[1]);
    for (const k of AS.EVENTS) { const p = AS.eventPay(k, 0, () => r); assert.ok(p > 0 && p % 50 === 0); }
  }
  assert.ok(AS.eventPay('getaway', 12, seq(.5)) > AS.eventPay('getaway', 0, seq(.5)));
  assert.equal(AS.eventPay('nope', 0), 0);
});
