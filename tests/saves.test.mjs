// node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import * as SV from '../src/saves.js';

const store = (init = {}) => { const m = new Map(Object.entries(init)); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), m }; };
const save = (o = {}) => ({ v: 2, done: ['m1', 'm2'], cash: 1234.7, ...o });

test('slot 1 is the save from before slots existed', () => {
  assert.equal(SV.slotKey(1), 'sixcity-save-v1');
  const st = store({ 'sixcity-save-v1': JSON.stringify(save()) });
  assert.equal(SV.activeSlot(st), 1);
  assert.deepEqual(SV.read(st, 1).done, ['m1', 'm2']);
  assert.equal(SV.read(st, 2), null);
});

test('the active slot is remembered, and junk falls back to slot 1', () => {
  const st = store();
  SV.setActive(st, 3);
  assert.equal(SV.activeSlot(st), 3);
  for (const bad of ['0', '4', '2.5', 'x', '']) { st.setItem(SV.ACTIVE_KEY, bad); assert.equal(SV.activeSlot(st), 1, bad); }
  assert.throws(() => SV.setActive(st, 4));
  assert.equal(SV.activeSlot({ getItem() { throw new Error('blocked'); } }), 1);
});

test('slots are kept apart: write, read, erase', () => {
  const st = store();
  SV.write(st, 2, save({ cash: 5 }));
  SV.write(st, 3, save({ cash: 9 }));
  assert.equal(SV.read(st, 2).cash, 5);
  assert.equal(SV.read(st, 3).cash, 9);
  SV.erase(st, 2);
  assert.equal(SV.read(st, 2), null);
  assert.equal(SV.read(st, 3).cash, 9);
  assert.throws(() => SV.write(st, 1, { cash: 1 }), /Not a Six City save/);
});

test('a corrupt slot reads as empty instead of breaking the menu', () => {
  const st = store({ 'sixcity-save-v1': '{oops', 'sixcity-save-2': '[1,2]', 'sixcity-save-3': JSON.stringify({ done: [1] }) });
  assert.deepEqual(SV.list(st).map(s => s.empty), [true, true, true]);
});

test('summaries show cash, missions, completion and where you were', () => {
  const s = SV.summary(save({ meta: { pct: 41.6, place: 'Kensington Market', ts: 1000 }, storyDone: true, state: { ts: 5 } }));
  assert.deepEqual(s, { cash: 1234, missions: 2, pct: 42, place: 'Kensington Market', ts: 1000, storyDone: true, started: true });
  const old = SV.summary(save({ state: { ts: 77 } })); // a save from before meta existed
  assert.equal(old.pct, 0); assert.equal(old.place, ''); assert.equal(old.ts, 77);
  assert.equal(SV.summary(save({ meta: { pct: 900 }, cash: 'lots' })).pct, 100);
  assert.equal(SV.summary(save({ cash: 'lots' })).cash, 0);
  const st = store({ 'sixcity-save-2': JSON.stringify(save()) });
  assert.deepEqual(SV.list(st).map(s => [s.slot, s.empty]), [[1, true], [2, false], [3, true]]);
});

test('export then import gives back the same save', () => {
  const s = save({ homes: ['kens'], meta: { pct: 10 } });
  const txt = SV.exportText(s, 42);
  const o = JSON.parse(txt);
  assert.equal(o.game, 'six-city'); assert.equal(o.exported, 42);
  assert.deepEqual(SV.importText(txt), s);
  assert.deepEqual(SV.importText(JSON.stringify(s)), s, 'a bare save copied out of localStorage works too');
  assert.throws(() => SV.exportText(null), /Nothing saved/);
});

test('import turns away things that are not saves', () => {
  for (const [txt, re] of [['', /empty/], ['not json', /isn't a Six City save/], ['{"done":"x"}', /isn't/], ['[]', /isn't/],
    [JSON.stringify({ game: 'six-city', kind: 'photo', save: save() }), /isn't/],
    [JSON.stringify({ game: 'six-city', kind: 'save', v: 2, save: save() }), /newer version/],
    ['x'.repeat(SV.MAX_IMPORT + 1), /too big/]])
    assert.throws(() => SV.importText(txt), re, txt.slice(0, 40));
});

test('file names and "last played"', () => {
  const t = new Date(2026, 10, 9, 15).getTime();
  assert.equal(SV.fileName(2, t), 'six-city-slot2-2026-11-09.json');
  assert.equal(SV.ago(t - 10e3, t), 'just now');
  assert.equal(SV.ago(t - 5 * 60e3, t), '5 min ago');
  assert.equal(SV.ago(t - 3 * 3600e3, t), '3 h ago');
  assert.equal(SV.ago(t - 30 * 3600e3, t), 'yesterday');
  assert.equal(SV.ago(t - 4 * 86400e3, t), '4 days ago');
  assert.equal(SV.ago(0, t), '');
});
