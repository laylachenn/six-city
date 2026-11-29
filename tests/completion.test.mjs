// node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import * as CP from '../src/completion.js';

const empty = () => ({ missions: { done: 0, total: 20 }, heists: { done: 0, total: 10 }, guns: { own: 1, total: 6 }, homes: { own: 0, total: 5 },
  biz: { own: 0, total: 6 }, turf: { mine: 0, total: 30 }, races: { won: 0, total: 7 }, jumps: { done: 0, total: 10 }, pads: { done: 0, total: 4 }, base: { done: 0, bulls: 0, total: 8 }, gigs: { trips: 0, best: 0, ratings: [] }, stats: {} });

// a save where everything is done
function full() {
  const s = empty();
  s.storyDone = true;
  for (const k of ['missions', 'heists']) s[k].done = s[k].total;
  s.guns.own = s.guns.total; s.homes.own = s.homes.total; s.biz.own = s.biz.total; s.turf.mine = s.turf.total;
  s.races.won = s.races.total; s.jumps.done = s.jumps.total; s.pads.done = s.pads.total; s.base = { done: 8, bulls: 3, total: 8 };
  s.gigs = { trips: 60, best: 20, ratings: Array(20).fill(5) };
  s.stats = { favours: 15, events: 10, robbed: 10, chopped: 5, turfWon: 5, lost5: 1, rides: 5, bizEarned: 50000, subway: 10, streetcar: 5,
    ferry: 3, photos: 10, meals: 10, clothes: 10, cuts: 3, bjHands: 25, bigWin: 10000, wheel: 3,
    skateLaps: 10, snowballs: 15, snowDrive: 5000, heliDist: 25000, bails: 1 };
  return s;
}

test('every goal has a real category, a unique id and a positive weight', () => {
  const ids = new Set();
  for (const g of CP.GOALS) {
    assert.ok(CP.CATS.some(c => c.id === g.cat), g.id);
    assert.ok(!ids.has(g.id), g.id); ids.add(g.id);
    assert.ok(g.w > 0 && g.name && g.desc);
  }
  for (const c of CP.CATS) assert.ok(CP.GOALS.some(g => g.cat === c.id), c.id);
});

test('a new game is at 0%, a finished one at exactly 100%', () => {
  assert.equal(CP.percent(empty()), 0);
  assert.equal(CP.percent(full()), 100);
  assert.equal(CP.newlyDone(empty()).length, 0);
  assert.equal(CP.newlyDone(full()).length, CP.GOALS.length);
});

test('partial progress counts, but 100% needs every last thing', () => {
  const s = full(); s.stats.meals = 9;
  assert.equal(CP.percent(s), 99);
  const p = empty(); p.stats.photos = 5;
  const g = CP.goal('photos');
  assert.deepEqual(CP.progress(g, p), { have: 5, need: 10, done: false, frac: .5 });
  assert.ok(CP.percent(p) >= 0 && CP.percent(p) < 2);
  // going over the target doesn't count extra
  p.stats.photos = 400; assert.equal(CP.progress(g, p).frac, 1);
});

test('newlyDone only returns goals not already announced', () => {
  const s = empty(); s.stats.photos = 10; s.stats.meals = 12;
  assert.deepEqual(CP.newlyDone(s).map(g => g.id).sort(), ['meals', 'photos']);
  assert.deepEqual(CP.newlyDone(s, ['photos']).map(g => g.id), ['meals']);
  assert.deepEqual(CP.newlyDone(s, ['photos', 'meals']), []);
});

test('an "all of them" goal with nothing to count is never done (its part of the game has not loaded)', () => {
  const s = empty(); s.races = { won: 0, total: 0 };
  assert.equal(CP.progress(CP.goal('races'), s).done, false);
  assert.ok(!CP.newlyDone(s).some(g => g.id === 'races'));
  // and a missing snapshot doesn't throw
  assert.equal(CP.percent({}), 0);
  assert.equal(CP.percent(undefined), 0);
});

test('the gig rating goal needs 20 trips at 4.8 or better', () => {
  const g = CP.goal('rated'), s = empty();
  s.gigs.ratings = Array(19).fill(5); assert.equal(CP.progress(g, s).done, false);
  s.gigs.ratings = Array(20).fill(5); assert.equal(CP.progress(g, s).done, true);
  s.gigs.ratings = [...Array(17).fill(5), 4, 4, 3]; assert.equal(CP.progress(g, s).done, true); // exactly 4.8
  s.gigs.ratings = [...Array(16).fill(5), 4, 4, 4, 3]; assert.equal(CP.progress(g, s).done, false); // 4.75
});

test('the sheet groups goals by category with progress labels', () => {
  const s = empty(); s.stats.bizEarned = 12345; s.stats.bigWin = 2500;
  const sh = CP.sheet(s);
  assert.equal(sh.length, CP.CATS.length);
  assert.equal(sh.reduce((a, c) => a + c.rows.length, 0), CP.GOALS.length);
  const row = id => sh.flatMap(c => c.rows).find(r => r.id === id);
  assert.equal(CP.label(row('takings')), '$12,345 / $50,000');
  assert.equal(CP.label(row('bigwin')), '◆2,500 / ◆10,000');
  assert.equal(CP.label(row('races')), '0 / 7');
  assert.equal(CP.label(row('story')), 'Not yet');
  assert.equal(CP.label(CP.sheet(full()).flatMap(c => c.rows).find(r => r.id === 'story')), 'Done');
});

test('helicopter goals: distance reads in km, and pads only count once they have loaded', () => {
  const s = empty(); s.stats.heliDist = 12345;
  const r = CP.sheet(s).flatMap(c => c.rows).find(q => q.id === 'flown');
  assert.equal(CP.label(r), '12.3 / 25 km');
  s.pads = { done: 0, total: 0 };
  assert.equal(CP.progress(CP.goal('pads'), s).done, false);
  s.pads = { done: 4, total: 4 };
  assert.equal(CP.progress(CP.goal('pads'), s).done, true);
});

test('BASE jumps: every target for Leap of Faith, three bullseyes for Dead Centre', () => {
  const s = empty();
  s.base = { done: 7, bulls: 2, total: 8 };
  assert.equal(CP.progress(CP.goal('base'), s).done, false);
  assert.equal(CP.progress(CP.goal('bulls'), s).done, false);
  s.base = { done: 8, bulls: 3, total: 8 };
  assert.equal(CP.progress(CP.goal('base'), s).done, true);
  assert.equal(CP.progress(CP.goal('bulls'), s).done, true);
  // not loaded yet: never done
  s.base = { done: 0, bulls: 0, total: 0 };
  assert.equal(CP.progress(CP.goal('bulls'), s).done, false);
});
