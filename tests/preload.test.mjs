// index.html lists every module the game loads as <link rel="modulepreload">, so the browser fetches them all at once instead of
// finding each one only after the module that imports it has arrived (~10 round trips in a row: 2.7 s before the engine was ready
// at 150 ms latency). This checks the list against the import graph: every module the page imports statically is preloaded, and
// every preloaded file of ours exists. Dynamic imports aren't required (the FBX loader only loads with realistic people).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HTML = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

export function importMap(html = HTML) { return JSON.parse(html.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]).imports; }

// a specifier as the page resolves it: our files as paths from the root, the rest as URLs through the import map
export function resolve(spec, from, map = importMap()) {
  if (spec.startsWith('.')) return path.posix.normalize(path.posix.join(path.posix.dirname(from), spec));
  if (map[spec]) return map[spec];
  const pre = Object.keys(map).filter(k => k.endsWith('/') && spec.startsWith(k)).sort((a, b) => b.length - a.length)[0];
  if (pre) return map[pre] + spec.slice(pre.length);
  throw new Error(`can't resolve ${spec} from ${from}`);
}

// the modules the page imports statically, in the order they're first reached; only our own files are read
export function moduleGraph(html = HTML) {
  const entries = [...html.matchAll(/<script type="module" src="([^"]+)"/g)].map(m => m[1]), seen = new Set(), out = [];
  const walk = f => {
    if (seen.has(f)) return; seen.add(f); out.push(f);
    if (/^https?:/.test(f)) return;
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
    for (const m of src.matchAll(/(?:^|[;\s])(?:import|export)\s*(?:[\w*{}\s,$]+?\s*from\s*)?['"]([^'"]+)['"]/g)) walk(resolve(m[1], f));
  };
  entries.forEach(walk);
  return out;
}

export const preloads = (html = HTML) => [...html.matchAll(/<link rel="modulepreload" href="([^"]+)"/g)].map(m => m[1]);

test('every module the page imports is preloaded', () => {
  const have = new Set(preloads()), missing = moduleGraph().filter(f => !have.has(f));
  assert.deepEqual(missing, [], 'add these to the modulepreload links in index.html');
});

test('every preloaded file of ours exists', () => {
  const gone = preloads().filter(f => !/^https?:/.test(f) && !fs.existsSync(path.join(ROOT, f)));
  assert.deepEqual(gone, []);
});

test('the preloads come after the import map', () => {
  assert.ok(HTML.indexOf('rel="modulepreload"') > HTML.indexOf('type="importmap"'), 'a module fetch before the import map makes the browser ignore the map');
});
