// Starts building the facade textures in background workers as soon as the game boots, so they're ready by the time the
// buildings need them. Resolves to Map key → {map,orm,emis,nrm}, each {bmp, srgb, rep} from a worker or {c, srgb, rep} (a canvas)
// when built here. Any set a worker couldn't build (no Worker/OffscreenCanvas support, or an error) is built on the main thread,
// from the same seed, so the result looks the same either way. ?texmain forces the main thread (to compare).
import { FACADE_KEYS, LANDMARK_KEYS, buildFacade } from './texgen.js';

const mainThread = (keys, REAL, out) => {
  const cv = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h || w; return c; };
  for (const key of keys) if (!out.has(key)) out.set(key, buildFacade(key, { cv, tex: (c, srgb, rep) => ({ c, srgb, rep }), REAL }));
  return out;
};

export function startFacades(REAL) {
  const out = new Map(), keys = [...FACADE_KEYS, ...LANDMARK_KEYS];
  if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined' || location.search.includes('texmain')) return Promise.resolve().then(() => mainThread(keys, REAL, out));
  // variants are heavier than base styles: deal them out so each worker gets a similar load
  const n = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 4) - 1)), parts = Array.from({ length: n }, () => []);
  [...keys].sort((a, b) => (b[0] === 'v') - (a[0] === 'v')).forEach((k, i) => parts[i % n].push(k));
  return Promise.all(parts.filter(p => p.length).map(part => new Promise(res => {
    let w;
    try { w = new Worker(new URL('./texworker.js', import.meta.url), { type: 'module' }); } catch (e) { res(); return; }
    w.onmessage = ({ data }) => {
      if (data.key) out.set(data.key, data.set);
      if (data.done || data.error) { if (data.error) console.warn('facade worker failed, building on the main thread:', data.error); w.terminate(); res(); }
    };
    w.onerror = e => { console.warn('facade worker failed, building on the main thread:', e.message); w.terminate(); res(); };
    w.postMessage({ keys: part, REAL });
  }))).then(() => mainThread(keys, REAL, out));
}
