// node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import * as WI from '../src/winter.js';

const seq = (...v) => { let i = 0; return () => v[i++ % v.length]; };

test('a new save starts in the season of the real date', () => {
  assert.equal(WI.seasonOf(WI.dayFromDate(new Date(2026, 0, 15))), 'Winter');
  assert.equal(WI.seasonOf(WI.dayFromDate(new Date(2026, 3, 10))), 'Spring');
  assert.equal(WI.seasonOf(WI.dayFromDate(new Date(2026, 6, 4))), 'Summer');
  assert.equal(WI.seasonOf(WI.dayFromDate(new Date(2026, 9, 1))), 'Fall');
  // late November is the last day of fall, so winter is one in-game day away
  const d = WI.dayFromDate(new Date(2026, 10, 28));
  assert.equal(WI.seasonOf(d), 'Fall');
  assert.equal(WI.seasonOf(d + 1), 'Winter');
  assert.equal(WI.seasonOf(WI.dayFromDate(new Date(2026, 11, 1))), 'Winter');
  assert.equal(WI.dayOfSeason(WI.dayFromDate(new Date(2026, 11, 1))), 1);
});

test('the year goes round: four days a season, then back to spring', () => {
  assert.deepEqual([0, 4, 8, 12, 16, 33.5].map(d => WI.seasonOf(d)), ['Spring', 'Summer', 'Fall', 'Winter', 'Spring', 'Spring']);
  assert.equal(WI.dayOfSeason(13.7), 2);
  assert.equal(WI.seasonOf(5, 'winter'), 'Winter');
  assert.equal(WI.seasonOf(13, 'summer'), 'Summer');
});

test('cold in winter, warm in summer, in between at the edges', () => {
  assert.equal(WI.coldness(13), 1);
  assert.equal(WI.coldness(6), 0);
  assert.ok(WI.coldness(11.5) > 0 && WI.coldness(11.5) < 1);
  assert.ok(WI.coldness(16.2) > 0 && WI.coldness(16.2) < 1); // first day of spring
  assert.equal(WI.coldness(16 + 2), 0);
  assert.equal(WI.coldness(6, 'winter'), 1);
  assert.equal(WI.coldness(13, 'summer'), 0);
});

test('trees: green in summer, turning through fall, bare in winter, back in spring', () => {
  assert.deepEqual(WI.foliage(5), { bare: 0, autumn: 0 });
  const early = WI.foliage(8.4), late = WI.foliage(11.8);
  assert.ok(early.autumn > 0 && early.bare === 0);
  assert.ok(late.autumn === 1 && late.bare > .8);
  assert.deepEqual(WI.foliage(13), { bare: 1, autumn: 1 });
  assert.ok(WI.foliage(16.1).bare > .9 && WI.foliage(19).bare === 0);
});

test('in the cold, rain turns to snow and the weather drifts between snowy modes', () => {
  assert.equal(WI.settle(WI.W.RAIN, 1), WI.W.SNOW);
  assert.equal(WI.settle(WI.W.STORM, 1), WI.W.BLIZZARD);
  assert.equal(WI.settle(WI.W.SNOW, 0), WI.W.RAIN);
  assert.equal(WI.settle(WI.W.CLOUDY, 1), WI.W.CLOUDY);
  for (let k = 0; k < 200; k++) {
    const m = WI.nextWeather(k % 7, 0, Math.random);
    assert.ok(m >= 0 && m <= 4, 'no new snow in summer');
  }
  // overcast in winter: picks from cloudy / snow / snow
  assert.equal(WI.nextWeather(WI.W.OVERCAST, 1, seq(0, .5)), WI.W.SNOW);
  assert.equal(WI.nextWeather(WI.W.OVERCAST, 1, seq(0, 0)), WI.W.CLOUDY);
  assert.equal(WI.nextWeather(WI.W.SNOW, 1, seq(0, .3)), WI.W.BLIZZARD);
});

test('snow piles up in about a minute, stays while it is freezing, melts in a thaw', () => {
  let c = 0;
  for (let t = 0; t < 30; t++) c = WI.stepCover(c, 1, 1, 1, 1);
  assert.ok(c > .45 && c < .55);
  for (let t = 0; t < 40; t++) c = WI.stepCover(c, 1.6, 1, 1, 1);
  assert.equal(c, 1);
  const kept = WI.stepCover(1, 0, 1, 0, 600); // a freezing night
  assert.equal(kept, 1);
  assert.ok(WI.stepCover(1, 0, 1, 1, 60) > .9);
  assert.equal(WI.stepCover(1, 0, 0, 1, 70), 0); // warm, sunny
  assert.equal(WI.stepCover(0, 1, 0, 1, 10), 0); // it doesn't settle when it's warm
});

test('slippery roads take grip and braking first', () => {
  assert.deepEqual(WI.carFeel(0), { grip: 1, accel: 1, brake: 1 });
  const f = WI.carFeel(WI.slickness(1, 1.6));
  assert.ok(f.grip < .5 && f.accel > .65 && f.brake < .6);
  assert.ok(WI.slickness(0, 1) > 0 && WI.slickness(0, 1) < .2);
  assert.equal(WI.slickness(5, 5), 1);
});

test('skating laps count full turns around the rink, either way, not wobbles', () => {
  const s = {};let laps = 0;
  for (let k = 0; k <= 72; k++) { const a = k / 36 * Math.PI * 2; laps += WI.lapStep(s, Math.sin(a) * 10, Math.cos(a) * 10, 0, 0); }
  assert.equal(laps, 2);
  const b = {};let back = 0;
  for (let k = 0; k <= 36; k++) { const a = -k / 36 * Math.PI * 2; back += WI.lapStep(b, Math.sin(a) * 8 + 5, Math.cos(a) * 8, 5, 0); }
  assert.equal(back, 1);
  const w = {};let wob = 0;
  for (let k = 0; k < 100; k++) wob += WI.lapStep(w, Math.sin(k) * 3, 10, 0, 0);
  assert.equal(wob, 0);
});

test('snowball reactions cover laughing, throwing back, running and fighting', () => {
  assert.equal(WI.snowballReaction(() => .1), 'laugh');
  assert.equal(WI.snowballReaction(() => .6), 'throw');
  assert.equal(WI.snowballReaction(() => .85), 'flee');
  assert.equal(WI.snowballReaction(() => .99), 'fight');
});
