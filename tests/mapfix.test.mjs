// node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { findFixes, applyFixes, inset } from '../src/mapfix.js';
import { unpack } from '../src/mapcodec.js';

const box = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
const vol = (p, b, h, more = {}) => ({ p, b, h, k: 'yes', f: 0, n: '', ...more });

test('a raised part with nothing under it is stood on the ground and made solid', () => {
  const map = { vols: [vol(box(0, 0, 20, 20), 30, 60)], solids: [], edges: [] };
  const fix = findFixes(map);
  assert.deepEqual(fix.ground, [0]);
  applyFixes(map, fix);
  assert.equal(map.vols[0].b, 0);
  assert.equal(map.solids.length, 1);
});

test('a raised part on top of another stays up; a bridge stays up; a street under it keeps it up', () => {
  const onPodium = { vols: [vol(box(0, 0, 20, 20), 0, 20), vol(box(2, 2, 18, 18), 20, 80)], solids: [], edges: [] };
  assert.deepEqual(findFixes(onPodium).ground, []);
  const bridge = { vols: [vol(box(0, 0, 20, 20), 8, 10, { k: 'bridge' })], solids: [], edges: [] };
  assert.deepEqual(findFixes(bridge).ground, []);
  const overStreet = { vols: [vol(box(0, 0, 20, 20), 8, 20)], solids: [], edges: [{ p: [[-10, 10], [30, 10]] }] };
  assert.deepEqual(findFixes(overStreet).ground, []);
});

test('the base under a tower streams with it', () => {
  const map = { vols: [vol(box(0, 0, 40, 40), 0, 20), vol(box(5, 5, 35, 35), 20, 150)], solids: [], edges: [] };
  const fix = findFixes(map);
  assert.deepEqual(fix.tb, [0]);
  applyFixes(map, fix);
  assert.equal(map.vols[0].tb, 1);
});

test('of two parts sharing a wall, the lower one is pulled in 10 cm', () => {
  const podium = box(0, 0, 40, 20), tower = box(0, 0, 20, 20); // same west, south and north walls
  const map = { vols: [vol(podium, 0, 20), vol(tower, 0, 146)], solids: [], edges: [] };
  const fix = findFixes(map);
  assert.deepEqual(fix.inset, [0, 1]);
  applyFixes(map, fix);
  assert.deepEqual(map.vols[0].p, inset(podium, .1));
  assert.deepEqual(map.vols[1].p, tower);
  const [x0, z0] = map.vols[0].p[0];
  assert.ok(Math.abs(Math.abs(x0) - .1) < 1e-9 && Math.abs(Math.abs(z0) - .1) < 1e-9, 'its corner moved 10 cm in both directions');
});

test('findFixes leaves the map alone, and applying its fixes is the same as working them out', () => {
  const make = () => ({ vols: [vol(box(0, 0, 40, 20), 0, 20), vol(box(0, 0, 20, 20), 0, 146), vol(box(100, 0, 120, 20), 30, 60)], solids: [], edges: [] });
  const map = make(), before = JSON.stringify(map), fix = findFixes(map);
  assert.equal(JSON.stringify(map), before);
  const a = make(); applyFixes(a, fix);
  const b = make(); applyFixes(b, JSON.parse(JSON.stringify(fix))); // as stored in the map
  assert.equal(JSON.stringify(a), JSON.stringify(b));
});

test("assets/toronto.bin's fixes are the ones its parts need", () => {
  const m = unpack(zlib.gunzipSync(fs.readFileSync(new URL('../assets/toronto.bin', import.meta.url))));
  assert.ok(m.fix, 'the map has its fixes: run node tools/build-map.mjs');
  const stored = m.fix; delete m.fix;
  assert.deepEqual(findFixes(m), stored, 'the stored fixes are out of date: run node tools/build-map.mjs');
});
