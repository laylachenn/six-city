// node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import * as ST from '../src/settings.js';

const store = (init = {}) => { const m = new Map(Object.entries(init)); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m }; };
const fresh = () => ST.sanitize(null);

test('nothing stored, junk or out-of-range values give the defaults', () => {
  assert.deepEqual(ST.load(store()), { master: 100, radio: 100, effects: 100, sens: 1, invertY: false, keys: {} });
  assert.deepEqual(ST.load(store({ [ST.KEY]: '{not json' })), fresh());
  const s = ST.sanitize({ master: 140, radio: -5, effects: 'loud', sens: 9, invertY: 'yes', keys: { KeyW: 'KeyZ', Nope: 'KeyB', KeyE: 'Escape', KeyF: 'KeyF', KeyR: 7 } });
  assert.deepEqual(s, { master: 100, radio: 0, effects: 100, sens: 3, invertY: false, keys: { KeyW: 'KeyZ' } });
});

test('settings survive a save and load', () => {
  const st = store(), s = { ...fresh(), master: 40, sens: 1.75, invertY: true, keys: { KeyE: 'KeyV' } };
  assert.ok(ST.save(st, s));
  assert.deepEqual(ST.load(st), s);
  assert.equal(ST.save({ setItem() { throw new Error('full'); } }, s), false);
});

test('binding a key another action has swaps the two', () => {
  const s = fresh();
  const r = ST.bind(s, 'KeyE', 'KeyF');
  assert.equal(r.swapped, 'KeyF');
  assert.deepEqual(r.keys, { KeyE: 'KeyF', KeyF: 'KeyE' });
  // and binding it back undoes both
  assert.deepEqual(ST.bind({ ...s, keys: r.keys }, 'KeyE', 'KeyE').keys, {});
});

test('menu, cutscene, weapon and radio keys cannot be bound', () => {
  for (const k of ['Escape', 'Enter', 'Digit3', 'Comma', 'KeyX', 'ArrowUp']) assert.match(ST.bind(fresh(), 'KeyW', k).error, /kept for/);
  assert.ok(ST.bind(fresh(), 'KeyW', 'KeyZ').keys);
});

test('two actions never end up on one key', () => {
  const s = ST.sanitize({ keys: { KeyW: 'KeyE' } }); // E still belongs to talk, so W's move is dropped
  assert.deepEqual(s.keys, {});
  const t = ST.sanitize({ keys: { KeyW: 'KeyZ', KeyE: 'KeyZ' } });
  assert.equal(Object.values(t.keys).filter(k => k === 'KeyZ').length, 1);
});

test('remap sends the new key to the action and swallows the old one', () => {
  const m = ST.remap({ KeyW: 'KeyZ' });
  assert.equal(m.get('KeyZ'), 'KeyW');
  assert.equal(m.get('KeyW'), null);
  assert.equal(m.get('KeyM'), undefined); // not an action: passes through
  const sw = ST.remap({ KeyE: 'KeyF', KeyF: 'KeyE' });
  assert.equal(sw.get('KeyF'), 'KeyE');
  assert.equal(sw.get('KeyE'), 'KeyF');
  const id = ST.remap({});
  for (const a of ST.ACTIONS) assert.equal(id.get(a.code), a.code);
});

test('key names, from the keyboard layout where there is one', () => {
  assert.equal(ST.keyName('KeyW'), 'W');
  assert.equal(ST.keyName('Digit4'), '4');
  assert.equal(ST.keyName('ShiftLeft'), 'Left Shift');
  assert.equal(ST.keyName('Slash'), '/');
  assert.equal(ST.keyName('Numpad5'), 'Num 5');
  const azerty = new Map([['KeyW', 'z'], ['KeyA', 'q'], ['KeyQ', 'a'], ['Slash', '!']]);
  assert.equal(ST.keyName('KeyW', azerty), 'Z');
  assert.equal(ST.keyName('Slash', azerty), '!');
  assert.equal(ST.keyName('Space', azerty), 'Space');
});

test('hints follow the keys', () => {
  assert.equal(ST.relabeler(fresh()), null); // nothing moved: text is left alone
  const r = ST.relabeler({ ...fresh(), keys: { KeyE: 'KeyV', KeyF: 'KeyH', Space: 'KeyB', KeyW: 'KeyI', KeyS: 'KeyK', KeyK: 'KeyO' } });
  assert.equal(r('Press E to go inside'), 'Press V to go inside');
  assert.equal(r('Engine dead — press F to get out'), 'Engine dead — press H to get out');
  assert.equal(r('Rotor spooling up… hold Space to lift off'), 'Rotor spooling up… hold B to lift off');
  assert.equal(r('Space to lift off · W/S fly · A/D turn · Shift to descend'), 'B to lift off · I/K fly · A/D turn · Shift to descend');
  assert.equal(r('120 m · Space to pull your chute · W track · A/D turn'), '120 m · B to pull your chute · I track · A/D turn');
  assert.equal(r('Press Enter to play'), 'Press Enter to play');
  assert.equal(r('Get a car (press F next to one)'), 'Get a car (press H next to one)');
  // AZERTY with nothing rebound still shows the letters printed on the keys
  const az = ST.relabeler(fresh(), new Map([['KeyW', 'z'], ['KeyA', 'q'], ['KeyQ', 'a']]));
  assert.equal(az('W/S fly · A/D turn'), 'Z/S fly · Q/D turn');
});

test('volume sliders: full is how the game always sounded, zero is silent', () => {
  assert.deepEqual(ST.gains(fresh()), { master: .5, radio: 1, effects: 1, voice: .9 });
  const g = ST.gains({ ...fresh(), master: 0, radio: 50 });
  assert.equal(g.master, 0); assert.equal(g.voice, 0); assert.equal(g.radio, .25);
});
