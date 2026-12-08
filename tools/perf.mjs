// Performance check: drives the game in Chrome through a fixed tour of heavy spots and compares against tests/perf-baseline.json.
//   npm run perf              compare with the baseline (exit 1 on a regression), about a minute
//   npm run perf -- --full    also the leak check (two more laps of the tour) and real frame times
//   npm run perf -- --update  record a new baseline
//   npm run perf -- --tris    where each spot's triangles go (by pass, then by material)
//   npm run perf -- --passes  GPU time by pass: shadow map, scene, ambient occlusion, bloom and the other post-processing
//   npm run perf -- --counts  only what comes out the same on any machine (draw calls, triangles, geometries, textures, programs)
//   npm run perf -- --software render with SwiftShader, no GPU needed; with --counts, what CI runs (both on when CI is set)
//   npm run perf -- --headed  watch it run · --only=load,yonge-dundas,casino  run some of it · --stages  load time per stage vs the baseline
// Load time is the real game (no ?test) from opening the page to the Play button being ready and the menu's first frame on screen
// (that frame compiles whatever shaders the warm-up missed, so it can freeze the menu), with the browser cache off,
// the faster of two loads; it fails past 25%, and the slowest loading stages are listed.
// Draw calls, triangles, geometries, textures and shader programs come out the same every run (Math.random is seeded,
// time, season and weather are fixed), so they fail the check past 15%. Update time is CPU and fails past 30%.
// GPU time is the median of 60 frames timed with WebGL timer queries (the frame budget at 60 fps is 16.7 ms).
// Render time, GPU time and real frame times depend on the GPU and what else the machine is doing: reported, never failed.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE = path.join(ROOT, 'tests/perf-baseline.json');
const argv = process.argv.slice(2), flag = n => argv.includes('--' + n), opt = n => argv.find(a => a.startsWith('--' + n + '='))?.split('=')[1];
const CHROME = process.env.CHROME || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(p => fs.existsSync(p));
const TOL = { calls: .15, tris: .15, geos: .15, tex: .15, progs: .15, updateMs: .30 };
const LOAD_TOL = .25, LOAD_FLOOR = 1000;
// --counts: no load time and no timings, which only mean something on the machine the baseline came from (CI has no GPU)
const COUNTS = flag('counts') || !!process.env.CI, SOFTWARE = flag('software') || !!process.env.CI;
const FLOOR = { calls: 20, tris: 20000, geos: 10, tex: 4, progs: 3, updateMs: .5 }; // ignore changes smaller than this, so tiny scenes don't flap

// [name, query, x, z, yaw, pitch, dist, extra]: street level is dist ~9, aerial (what a helicopter sees) is dist 150+
const LOAD = 'season=summer&weather=clear&time=13';
const SPOTS = [
  ['yonge-dundas', LOAD, 360, -377, 0, .22, 9],
  ['financial', LOAD, -40, 300, 2.2, .25, 10],
  ['union', LOAD, -27, 730, 0, .22, 9],
  ['skyline-aerial', LOAD, -622, 896, .6, .45, 220],
  ['harbour', LOAD, 0, 1180, 3.1, .2, 14],
  ['kensington', LOAD, -1264, -680, 0, .22, 9],
  ['north-york', LOAD, 1407, -12948, 0, .22, 9],
  ['casino', LOAD, null, null, 0, .35, 7, 'casino'],
  ['night-downtown', LOAD, 360, -377, 0, .22, 9, 'night'],
  ['winter-snow', 'season=winter&weather=snow&time=13', -39, -96, 0, .22, 10],
];

const FULL = flag('full');
const fmt = (k, v) => k === 'tris' ? (v / 1000).toFixed(0) + 'k' : /Ms|p\d+/.test(k) ? v.toFixed(2) : String(v);

function serve() {
  const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png',
    '.jpg': 'image/jpeg', '.webp': 'image/webp', '.gltf': 'model/gltf+json', '.glb': 'model/gltf-binary', '.bin': 'application/octet-stream', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.svg': 'image/svg+xml' };
  const srv = http.createServer((req, res) => {
    const u = decodeURIComponent(new URL(req.url, 'http://x').pathname), f = path.join(ROOT, u === '/' ? 'index.html' : u);
    if (!f.startsWith(ROOT)) { res.writeHead(403).end(); return; }
    fs.readFile(f, (e, b) => { if (e) { res.writeHead(404).end(); return; } res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }).end(b); });
  });
  return new Promise(r => srv.listen(0, '127.0.0.1', () => r(srv)));
}

const SEED = `{let s=1234567;Math.random=()=>{s|=0;s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}`;

async function openGame(browser, port, query) {
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 720 });
  await page.evaluateOnNewDocument(SEED);
  const errs = [];
  page.on('pageerror', e => errs.push(e.message));
  let chars;
  const charsDone = new Promise(r => { chars = r; });
  page.on('console', m => { const t = m.text(); if (t.startsWith('CHARS')) chars(); });
  await page.goto(`http://127.0.0.1:${port}/?test&${query}`, { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction('window.__perf&&window.__tp', { timeout: 120000 });
  await Promise.race([charsDone, new Promise(r => setTimeout(r, 30000))]);
  if (errs.length) throw new Error('page errors: ' + errs.join(' | '));
  await page.evaluate(() => window.__perf.lockPR(1));
  return page;
}

const settle = page => page.evaluate(async () => {
  const P = window.__perf, wait = ms => new Promise(r => setTimeout(r, ms));
  for (let k = 0; k < 4; k++) { window.__step(30); await wait(250); } // let streaming, traffic and people catch up with the teleport
  P.drain(); window.__step(2); // then finish streaming: a slow machine (software rendering) would otherwise measure a half-built city
});

async function visit(page, s) {
  const [, , x, z, yaw, pitch, dist, extra] = s;
  await page.evaluate(({ x, z, yaw, pitch, dist, extra }) => {
    if (extra === 'casino') { window.__enter(window.__doors().find(([id]) => /casino|lucky/i.test(id))[0]); return; }
    window.__G.time = extra === 'night' ? 22 : 13;
    window.__tp(x, z, yaw, pitch, dist);
  }, { x, z, yaw, pitch, dist, extra });
  await settle(page);
  if (extra === 'casino') await page.evaluate(() => window.__exit());
}

async function measure(page, spot) {
  const [name, , x, z, yaw, pitch, dist, extra] = spot;
  const where = await page.evaluate(({ x, z, yaw, pitch, dist, extra }) => {
    if (extra === 'casino') {
      const d = window.__doors().find(([id]) => /casino|lucky/i.test(id));
      if (!d) throw new Error('no casino door');
      window.__enter(d[0]);
      return 'inside ' + d[0];
    }
    if (extra === 'night') window.__G.time = 22;
    return window.__tp(x, z, yaw, pitch, dist);
  }, { x, z, yaw, pitch, dist, extra });
  if (extra === 'casino') await page.waitForFunction('window.__perf.IN', { timeout: 15000 });
  await settle(page);
  if (extra === 'casino') await page.evaluate(({ yaw, pitch, dist }) => window.__cam(yaw, pitch, dist), { yaw, pitch, dist });
  const r = await page.evaluate(async (full, counts) => {
    const P = window.__perf, c = P.counts();
    if (counts) return c;
    c.updateMs = P.update(300);
    c.renderMs = P.render(30);
    const g = await P.gpu(60); if (g) { c.gpuMs = g.p50; c.gpuP90 = g.p90; }
    if (!full) return c;
    const ts = [];
    await new Promise(res => { let last = performance.now(); const end = last + 2500; const f = now => { ts.push(now - last); last = now; now < end ? requestAnimationFrame(f) : res(); }; requestAnimationFrame(f); });
    ts.shift(); ts.sort((a, b) => a - b);
    c.frameP50 = ts[ts.length >> 1]; c.frameP95 = ts[Math.floor(ts.length * .95)];
    return c;
  }, FULL, COUNTS);
  r.where = where;
  if (flag('tris')) r.triBreak = await page.evaluate(() => window.__perf.tris());
  if (flag('passes')) r.passes = await page.evaluate(() => window.__perf.gpuPasses(60));
  return r;
}

// window.__boot(progress, label) is the loading bar (index.html): log when each label shows, and when the menu is ready
// window.__bootDone, then two animation frames later the game's first frame has been drawn
const BOOT_MARKS = `{const M=window.__loadMarks=[];let f;Object.defineProperty(window,'__boot',{configurable:true,set(v){f=v;},get(){return(p,l)=>{if(l)M.push([l,performance.now()]);return f&&f(p,l);};}});
  let done;Object.defineProperty(window,'__bootDone',{configurable:true,set(v){done=v;if(!v)return;M.push(['first frame',performance.now()]);
    requestAnimationFrame(()=>requestAnimationFrame(()=>{M.push(['shown',performance.now()]);window.__shown=true;}));},get(){return done;}});}`;

async function loadTime(browser, port) {
  let best = null;
  for (let k = 0; k < 2; k++) {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 720 });
    await page.setCacheEnabled(false);
    await page.evaluateOnNewDocument(BOOT_MARKS);
    await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'load', timeout: 120000 });
    await page.waitForFunction('window.__shown', { timeout: 120000, polling: 50 });
    const marks = await page.evaluate(() => window.__loadMarks);
    await page.close();
    const ms = Math.round(marks.at(-1)[1]), stages = {};
    let prev = ['page', 0];
    for (const m of marks) { stages[prev[0]] = Math.round((stages[prev[0]] || 0) + m[1] - prev[1]); prev = m; }
    if (!best || ms < best.ms) best = { ms, stages };
  }
  return best;
}

async function heapMB(page) {
  const cdp = await page.createCDPSession();
  await cdp.send('HeapProfiler.collectGarbage');
  const { usedSize } = await cdp.send('Runtime.getHeapUsage');
  return +(usedSize / 1048576).toFixed(1);
}

async function main() {
  if (!CHROME) throw new Error('Chrome not found: set CHROME=/path/to/chrome');
  const only = opt('only')?.split(','), spots = SPOTS.filter(s => !only || only.includes(s[0])), doLoad = !COUNTS && (!only || only.includes('load'));
  const srv = await serve(), port = srv.address().port;
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: !flag('headed'), protocolTimeout: 300000,
    args: [...(SOFTWARE ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist']), '--enable-privileged-webgl-extensions', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--autoplay-policy=no-user-gesture-required'] });
  const out = { when: new Date().toISOString(), gpu: '', spots: {}, leak: null };
  try {
    if (doLoad) {
      process.stdout.write(`  ${'load'.padEnd(16)}`);
      out.load = await loadTime(browser, port);
      const top = Object.entries(out.load.stages).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([l, ms]) => `${l} ${(ms / 1000).toFixed(1)}s`).join(' · ');
      console.log(`${(out.load.ms / 1000).toFixed(1)}s to a live menu   (slowest: ${top})`);
    }
    const groups = [...new Set(spots.map(s => s[1]))];
    for (const q of groups) {
      const page = await openGame(browser, port, q);
      if (!out.gpu) out.gpu = await page.evaluate(() => { const gl = document.createElement('canvas').getContext('webgl2'), e = gl?.getExtension('WEBGL_debug_renderer_info'); return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'unknown'; });
      const mine = spots.filter(s => s[1] === q);
      let first = null;
      for (const s of mine) {
        process.stdout.write(`  ${s[0].padEnd(16)}`);
        const r = await measure(page, s);
        out.spots[s[0]] = r;
        console.log(`${r.calls} calls · ${fmt('tris', r.tris)} tris · ${r.geos} geos · ${r.tex} tex · ${COUNTS ? '' : `update ${r.updateMs.toFixed(2)}ms · render ${r.renderMs.toFixed(1)}ms`}${r.gpuMs ? ` · gpu ${r.gpuMs.toFixed(1)}ms (p90 ${r.gpuP90.toFixed(1)})` : ''}${FULL ? ` · frame p95 ${r.frameP95.toFixed(1)}ms` : ''}   (${r.where})`);
        if (r.passes) {
          const { total, passes } = r.passes, ms = v => v.toFixed(2).padStart(6) + ' ms', rows = Object.entries(passes);
          const rest = total - rows.reduce((a, [, v]) => a + v, 0);
          console.log(`      gpu by pass (each: whole frame minus the frame without it; whole frame ${ms(total).trim()}):`);
          for (const [n, v] of [...rows, ['scene and the rest', rest]].sort((a, b) => b[1] - a[1])) console.log(`        ${n.padEnd(26)} ${ms(v)}  ${Math.round(v / total * 100)}%`);
          delete r.passes;
        }
        if (r.triBreak) {
          const T = r.triBreak, k = v => (v / 1000).toFixed(0) + 'k', pc = v => Math.round(v / T.all * 100) + '%';
          console.log(`      frame ${k(T.all)} = shadow map ${k(T.shadow)} (${pc(T.shadow)}) + ambient occlusion ${k(T.ao)} (${pc(T.ao)}) + the rest ${k(T.all - T.shadow - T.ao)}; main view on screen ${k(T.main)}`);
          console.log('      by kind: ' + Object.entries(T.cats).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([c, v]) => `${c} ${k(v)}`).join(' · '));
          for (const [t, e] of Object.entries(T.tiles).sort((a, b) => b[1].tris - a[1].tris)) console.log(`      buildings ${t.padEnd(26)} ${k(e.tris).padStart(6)}  (plain walls ${k(e.plain)}, casting shadows ${k(e.shadow)})`);
          console.log('      shadow map casters:');
          for (const e of T.shadowTop) console.log(`      ${k(e.tris).padStart(6)}  ${e.obj.padEnd(9)} ${e.mat.padEnd(14)} ${String(e.objs).padStart(4)} objs ${String(e.inst).padStart(5)} inst × ${String(e.per).padStart(5)} tris  ${e.col}  at ${e.at} r${e.r}${e.cull ? '' : '  (never culled)'}`);
          const C = T.calls, cp = v => Math.round(v / C.all * 100) + '%';
          console.log(`      calls ${C.all} = shadow map ${C.shadow} (${cp(C.shadow)}) + ambient occlusion ${C.ao} (${cp(C.ao)}) + the rest ${C.all - C.shadow - C.ao}; main view on screen ${C.main}`);
          console.log('      calls by kind: ' + Object.entries(C.cats).sort((a, b) => b[1] - a[1]).slice(0, 14).map(([c, v]) => `${c} ${v}`).join(' · '));
          for (const e of C.top) console.log(`      ${String(e.calls).padStart(5)} calls  ${e.obj.padEnd(9)} ${e.mat.padEnd(12)} ${String(e.objs).padStart(5)} objs ${k(e.tris).padStart(6)} tris  ~${String(e.d).padStart(4)} m  ${e.shadow ? 'shadow' : '      '} ${e.col} ${e.map}  at ${e.at}`);
          console.log('      -- by triangles --');
          for (const e of T.top) console.log(`      ${k(e.tris).padStart(6)} ${String(Math.round(e.tris / T.main * 100)).padStart(3)}%  ${e.obj.padEnd(9)} ${e.mat.padEnd(12)} ${String(e.objs).padStart(5)} objs ${String(e.inst).padStart(6)} inst × ${String(e.per).padStart(5)} tris  ~${String(e.d).padStart(4)} m  L${e.layer}  ${e.shadow ? 'shadow' : '      '} ${e.col} ${e.map}  at ${e.at} r${e.r}`);
        }
        delete r.triBreak;
        if (!first && !s[7]) first = { s, r };
        if (s[7] === 'casino') await page.evaluate(() => window.__exit());
        if (s[7] === 'night') await page.evaluate(() => { window.__G.time = 13; });
      }
      // leak check: a first lap fills the caches (interiors, shared textures), so lap again and compare the two returns to the start.
      // Whatever is still growing on the second lap is a leak.
      if (FULL && first && mine.length > 2) {
        const back = [];
        for (let lap = 0; lap < 2; lap++) {
          for (const s of mine.slice(1)) await visit(page, s);
          await visit(page, first.s);
          back.push({ ...(await page.evaluate(() => window.__perf.counts())), heap: await heapMB(page) });
        }
        const [a, b] = back;
        out.leak = { spot: first.s[0], geos: [a.geos, b.geos], tex: [a.tex, b.tex], objs: [a.objs, b.objs], heapMB: [a.heap, b.heap] };
        console.log(`  leak check at ${first.s[0]} (lap 1 → lap 2): geos ${a.geos}→${b.geos} · tex ${a.tex}→${b.tex} · objects ${a.objs}→${b.objs} · heap ${a.heap}→${b.heap} MB`);
      }
      await page.close();
    }
  } finally { await browser.close(); srv.close(); }
  console.log(`  gpu: ${out.gpu}`);

  const fails = [];
  if (out.leak) {
    const L = out.leak, grew = ([a, b], f, fl) => b - a > Math.max(a * f, fl);
    if (grew(L.geos, .05, 10)) fails.push(`leak: geometries ${L.geos[0]}→${L.geos[1]} on the second lap`);
    if (grew(L.tex, .05, 4)) fails.push(`leak: textures ${L.tex[0]}→${L.tex[1]} on the second lap`);
    if (grew(L.heapMB, .1, 15)) fails.push(`leak: JS heap ${L.heapMB[0]}→${L.heapMB[1]} MB on the second lap`);
  }
  if (flag('update') && COUNTS) { console.log('\n--update records timings and load time too: run it without --counts or --software, on the GPU'); process.exit(1); }
  if (flag('update')) {
    const prev = fs.existsSync(BASE) && only ? JSON.parse(fs.readFileSync(BASE, 'utf8')) : { spots: {} };
    for (const k in out.spots) { const { where, frameP50, frameP95, ...rest } = out.spots[k]; prev.spots[k] = rest; }
    fs.writeFileSync(BASE, JSON.stringify({ when: out.when, gpu: out.gpu || prev.gpu, load: out.load || prev.load, spots: prev.spots }, null, 1) + '\n');
    console.log(`\nbaseline written to ${path.relative(ROOT, BASE)}`);
  } else if (fs.existsSync(BASE)) {
    const base = JSON.parse(fs.readFileSync(BASE, 'utf8'));
    if (out.gpu && base.gpu !== out.gpu && !COUNTS) console.log(`  note: baseline was recorded on ${base.gpu}; update and load times may not compare`);
    if (out.load && base.load) {
      const d = out.load.ms - base.load.ms, s = v => (v / 1000).toFixed(1) + 's';
      if (d > Math.max(base.load.ms * LOAD_TOL, LOAD_FLOOR)) {
        const worse = Object.entries(out.load.stages).map(([l, ms]) => [l, ms - (base.load.stages[l] || 0)]).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([l, ms]) => `${l} +${s(ms)}`).join(', ');
        fails.push(`load time ${s(base.load.ms)} → ${s(out.load.ms)} (+${Math.round(d / base.load.ms * 100)}%; most of it in ${worse})`);
      }
      if (flag('stages')) for (const [l, ms] of Object.entries(out.load.stages)) console.log(`    ${l.padEnd(22)} ${String(base.load.stages[l] ?? '-').padStart(5)} → ${String(ms).padStart(5)} ms`);
      if (d > Math.max(base.load.ms * LOAD_TOL, LOAD_FLOOR)) {} else if (-d > Math.max(base.load.ms * LOAD_TOL, LOAD_FLOOR)) console.log(`  load time improved ${s(base.load.ms)} → ${s(out.load.ms)}: run with --update to lock it in`);
    }
    for (const [name, r] of Object.entries(out.spots)) {
      const b = base.spots[name];
      if (!b) { console.log(`  ${name}: not in the baseline (run with --update)`); continue; }
      for (const k in TOL) {
        if (COUNTS && (k === 'updateMs' || k === 'geos')) continue; // geometries count every upload so far, which depends on how many frames were drawn
        const d = r[k] - b[k];
        if (d > Math.max(b[k] * TOL[k], FLOOR[k])) fails.push(`${name} ${k} ${fmt(k, b[k])} → ${fmt(k, r[k])} (+${Math.round(d / b[k] * 100)}%)`);
        else if (-d > Math.max(b[k] * TOL[k], FLOOR[k])) console.log(`  ${name} ${k} improved ${fmt(k, b[k])} → ${fmt(k, r[k])}: run with --update to lock it in`);
      }
    }
  } else console.log('\nno baseline yet: run with --update to record one');

  if (fails.length) { console.log('\nREGRESSIONS\n  ' + fails.join('\n  ')); process.exit(1); }
  console.log('\nok');
}

main().catch(e => { console.error(e); process.exit(1); });
