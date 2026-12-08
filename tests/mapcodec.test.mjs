// node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { pack, unpack } from '../src/mapcodec.js';

// the same text JSON.stringify gives the original: values, key order and all
const same = v => assert.equal(JSON.stringify(unpack(pack(v))), JSON.stringify(v));

test('scalars and empties', () => {
  for (const v of [0, -3, 1.5, -0.25, 1e-7, 2 ** 52, 123456789.125, '', 'é ✿ 🪂', true, false, null, [], {}, [[]], [{}], { a: [] }]) same(v);
});

test('number columns: scaled to whole numbers where that is exact, float64 where not', () => {
  same([1316.2, -2088.5, 0, 7, -14800, 12.25, 0.001]); // x1000
  same([Math.PI, 1 / 3, 1.1, -2.2]);                      // float64
  same([1e15, -1e15, 3]);                                 // too big to scale: float64
  same(Array.from({ length: 1000 }, (_, i) => Math.round(Math.sin(i) * 1e4) / 10));
});

test('points, outlines and objects that differ in which keys they have and in what order', () => {
  same({
    vols: [
      { p: [[1.5, 2], [3, -4.1], [0, 0]], h: 13.6, k: 'university', n: 'Wallberg Building' },
      { p: [[9, 9]], h: 4, k: '', n: '', part: 'yes' },
      { n: 'keys in another order', h: 2, p: [] },
      { h: 1 },
    ],
    edges: [{ a: 0, b: 1, p: [[0, 0], [1, 1]], tram: 0 }, { a: 1, b: 2, p: [[1, 1], [2, 0], [3, 3]], tram: 1 }],
    trees: [-467.4, -1464.7, -526.2, -1284.3],
    landmarks: { cn: { c: [1, 2], h: 553 }, 'Maple Leaf Square': { c: [3, 4] } },
  });
});

test('mixed columns: numbers, strings, booleans, null, arrays and objects side by side', () => {
  same([1, 'a', true, null, false, [1, 'b'], { x: 1 }, 2.5, 'a', [null], { y: [true] }]);
  same([[1, 2], [1, 2, 3], ['a', 'b'], [true, null]]);
  same({ a: [1, 2, 3, 4], b: [[1, 2, 3, 4], [5, 6, 7, 8]], c: [[1, 'x'], [2, 'y']] });
});

test('not a map file', () => {
  assert.throws(() => unpack(new TextEncoder().encode('{"nodes":[]}')), /not a map file/);
});

test('assets/toronto.bin unpacks to the map', () => {
  const m = unpack(zlib.gunzipSync(fs.readFileSync(new URL('../assets/toronto.bin', import.meta.url))));
  assert.ok(m.vols.length > 50000 && m.nodes.length > 5000 && m.edges.length > 5000);
  assert.equal(typeof m.vols[0].p[0][0], 'number');
  assert.equal(m.landmarks.cn.h, 553);
  const json = new URL('../assets/toronto.json', import.meta.url); // only there after tools/build-map.mjs has run here
  if (fs.existsSync(json)) assert.equal(JSON.stringify(m), fs.readFileSync(json, 'utf8'), 'toronto.bin is out of date with toronto.json: run node tools/build-map.mjs');
});
