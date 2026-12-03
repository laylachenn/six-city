// Smoke test: drives the whole game in Chrome and fails on anything that breaks, a page error above all.
//   npm run smoke               everything (~2-3 min)
//   npm run smoke -- --only=grid,interiors,missions,favours,events,races,vehicles,chutes,winter,ui,cutscenes
//   npm run smoke -- --headed   watch it run
// Phases: fly the camera over the whole play area on a grid (so every streamed block and on-demand prop chunk gets built and drawn),
// step into every interior, start every mission, favour, street event and race, ride each kind of vehicle, BASE jump, winter and
// the rink, open the map, board and character screens, play every cutscene. After each step it checks for page errors, thrown hooks,
// NaN in the player's or pedestrians' positions, and frames over FRAME_MS (time spent in the test's own simulated frames is left out).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2), flag = n => argv.includes('--' + n), opt = n => argv.find(a => a.startsWith('--' + n + '='))?.split('=')[1];
const CHROME = process.env.CHROME || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(p => fs.existsSync(p));
const FRAME_MS = 1000, GRID = 700, HOME = [360, -377];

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
// in the page: simulated frames (window.__step) are timed so the frame monitor can leave them out, and a check for NaN positions
const RIG = `{const W=window;W.__sm={stepMs:0,maxGap:0,gapAt:'',phase:'load'};
  const watch=()=>{let last=performance.now(),lastStep=0;const f=now=>{const S=W.__sm,gap=now-last-(S.stepMs-lastStep);
    if(S.armed&&gap>S.maxGap){S.maxGap=gap;S.gapAt=S.phase;}last=now;lastStep=S.stepMs;requestAnimationFrame(f);};requestAnimationFrame(f);};watch();
  W.__sim=async n=>{const S=W.__sm;for(let k=0;k<n;k+=30){const t=performance.now();W.__step(Math.min(30,n-k));S.stepMs+=performance.now()-t;
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));}};
  W.__nan=()=>{const bad=[],P=W.__dbg&&W.__dbg.player;const chk=(w,o,ks)=>{if(o)for(const k of ks)if(typeof o[k]==='number'&&!Number.isFinite(o[k]))bad.push(w+'.'+k);};
    chk('player',P,['x','y','z','th']);chk('car',W.__G&&W.__G.car,['x','z','vx','vz']);(W.__peds||[]).forEach((p,i)=>chk('ped'+i,p,['x','z']));return bad;};}`;

async function main() {
  if (!CHROME) throw new Error('Chrome not found: set CHROME=/path/to/chrome');
  const only = opt('only')?.split(','), want = n => !only || only.includes(n);
  const srv = await serve(), port = srv.address().port;
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: !flag('headed'), protocolTimeout: 600000,
    args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--autoplay-policy=no-user-gesture-required'] });
  const fails = [], skips = [], t0 = Date.now();
  let phase = 'load', item = '';
  const fail = (what, msg) => { fails.push(`${phase}${item ? ' · ' + item : ''}: ${what}: ${msg}`); };
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 720 });
    await page.evaluateOnNewDocument(SEED);
    await page.evaluateOnNewDocument(RIG);
    page.on('pageerror', e => fail('page error', e.message.split('\n')[0]));
    page.on('console', m => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) fail('console error', m.text().slice(0, 200)); });
    let chars; const charsDone = new Promise(r => { chars = r; });
    page.on('console', m => { if (m.text().startsWith('CHARS')) chars(); });
    await page.goto(`http://127.0.0.1:${port}/?test&season=summer&weather=clear&time=13`, { waitUntil: 'load', timeout: 120000 });
    await page.waitForFunction('window.__perf&&window.__tp&&window.__sim', { timeout: 120000 });
    await Promise.race([charsDone, new Promise(r => setTimeout(r, 30000))]);
    await page.evaluate(() => { window.__perf.lockPR(1); window.__sm.armed = true; });

    const ev = (fn, ...a) => page.evaluate(fn, ...a);
    // run one item: its body in the page, then simulated frames, then the checks
    const run = async (name, body, frames = 120, arg) => {
      item = name;
      try { const r = await ev(body, arg); if (r && typeof r === 'string' && /^(no |not )/.test(r)) skips.push(`${phase} · ${name}: ${r}`); } catch (e) { fail('threw', e.message.split('\n')[0]); }
      try { await ev(n => window.__sim(n), frames); } catch (e) { fail('frames threw', e.message.split('\n')[0]); }
      const bad = await ev(() => window.__nan()); if (bad.length) fail('NaN', bad.slice(0, 5).join(', '));
    };
    // back to a calm state between items: no mission, cutscene or vehicle, at street level downtown at noon
    const reset = () => ev(async ([x, z]) => {
      const W = window;
      if (W.__ms && W.__ms()) W.__fail();
      if (W.__CUT && W.__CUT()) W.__endCut();
      for (let k = 0; k < 3 && W.__G.car; k++) { const c = W.__G.car; c.vx = c.vz = 0; if (c.vy) c.vy = 0; W.__toggleCar(); W.__step(2); }
      if (W.__IN && W.__IN()) W.__exit();
      W.__G.time = 13; W.__tp(x, z, 0, .22, 9); await W.__sim(30);
    }, HOME);
    const start = name => { phase = name; item = ''; process.stdout.write(`  ${name.padEnd(11)}`); return Date.now(); };
    const done = (t, n) => { item = ''; console.log(`${String(n).padStart(4)} steps  ${((Date.now() - t) / 1000).toFixed(1).padStart(5)} s`); };
    const setPhase = n => ev(p => { window.__sm.phase = p; }, n);

    if (want('grid')) {
      const t = start('grid'); await setPhase('grid');
      const P = await ev(() => ({ x0: -2900, x1: 7000, z0: -14800, z1: 1560 }));
      let n = 0;
      for (let z = P.z0; z <= P.z1; z += GRID) for (let x = P.x0; x <= P.x1; x += GRID) {
        n++; await run(`${x},${z}`, ([x, z]) => { window.__tp(x, z, (x + z) % 6, .35, 30); }, 10, [x, z]);
      }
      // the island and the harbour, at night (lamps, windows, bloom)
      for (const [x, z] of [[0, 1180], [-622, 896], [300, 2200], [-1500, 2600]]) { n++; await run(`night ${x},${z}`, ([x, z]) => { window.__G.time = 22; window.__tp(x, z, 3, .3, 40); }, 30, [x, z]); }
      await reset(); done(t, n);
    }
    if (want('interiors')) {
      const t = start('interiors'); await setPhase('interiors');
      const doors = await ev(() => window.__doors().map(d => d[0]));
      for (const id of doors) { await run(id, id => { window.__enter(id); }, 30, id); await ev(() => { if (window.__IN()) window.__exit(); }); }
      await reset(); done(t, doors.length);
    }
    if (want('missions')) {
      const t = start('missions'); await setPhase('missions');
      const ids = await ev(() => window.__dbg.MISSIONS.map(m => m.id));
      for (const id of ids) { await run(id, id => { window.__mission(id); }, 300, id); await reset(); }
      done(t, ids.length);
    }
    if (want('favours')) {
      const t = start('favours'); await setPhase('favours');
      const ks = await ev(() => Object.keys(window.__fv.wait || {}));
      for (const k of ks) { await run(k, k => { window.__favStart(k); }, 300, k); await reset(); }
      done(t, ks.length);
    }
    if (want('events')) {
      const t = start('events'); await setPhase('events');
      const ks = ['snatch', 'getaway', 'crew'];
      for (const k of ks) { await run(k, k => { if (window.__event(k) === false) return 'no event here (nothing nearby to start it)'; }, 300, k); await reset(); }
      done(t, ks.length);
    }
    if (want('races')) {
      const t = start('races'); await setPhase('races');
      const ids = await ev(async () => (await import('/src/races.js')).RACES.map(r => r.id));
      for (const id of ids) { await run(id, id => window.__raceGo(id), 300, id); await reset(); }
      done(t, ids.length);
    }
    if (want('vehicles')) {
      const t = start('vehicles'); await setPhase('vehicles');
      const list = [
        ['car', () => { window.__gigCar(); }],
        ['gig: rideshare', () => { window.__gigCar(); window.__gigSet('ride'); }],
        ['gig: delivery', () => { window.__bikeGo('City Bike'); window.__gigSet('food'); }],
        ['sport bike', () => window.__bikeGo('Sport Bike') ? 0 : 'no sport bike'],
        ['cruiser', () => window.__bikeGo('Cruiser') ? 0 : 'no cruiser'],
        ['city bike', () => window.__bikeGo('City Bike') ? 0 : 'no city bike'],
        ['streetcar', () => window.__tramGo() ? 0 : 'no streetcar'],
        ['boat', () => { window.__boat(0); }],
        // set the harbour clock so ferry 0 has just docked at its city gate, walk there, then board once a frame has seen it in
        ['ferry: to the dock', () => { const H = window.__hb, r = H.F[0].r; H.t = ((r.cycle - r.offset) % r.cycle + r.cycle) % r.cycle + 2; window.__ferryGo(0, 'A'); }, 10],
        ['ferry: board and sail', () => { window.__G.cash = Math.max(window.__G.cash, 100); return window.__fboard() === true ? 0 : 'no ferry boarded'; }], // the fare
        ['helicopter 0', () => { window.__heliGo(0); }],
        ['helicopter 1', () => { window.__heliGo(1); }],
      ];
      for (const [name, fn, frames] of list) { await run(name, fn, frames || 300); if (frames) continue; await ev(() => window.__gigSet(null)); await reset(); }
      done(t, list.length);
    }
    if (want('chutes')) {
      const t = start('chutes'); await setPhase('chutes');
      const ids = await ev(() => window.__chute().sites.map(s => s.id));
      for (const id of ids) {
        await run(id, id => { const r = window.__chuteUp(id); if (r) return r; return window.__chuteJump() || undefined; }, 120, id);
        await run(id + ' landing', () => { window.__chutePull(); }, 1200);
        await reset();
      }
      done(t, ids.length);
    }
    if (want('winter')) {
      const t = start('winter'); await setPhase('winter');
      await run('winter', () => { window.__seasonSet('winter'); }, 120);
      await run('rink', () => window.__toRink(0), 300);
      await run('snow downtown', () => { window.__tp(-39, -96, 0, .22, 10); }, 120);
      await run('back to summer', () => { window.__seasonSet('summer'); }, 120);
      await reset(); done(t, 4);
    }
    if (want('ui')) {
      const t = start('ui'); await setPhase('ui');
      await run('map', () => { window.__openMap(); }, 30); await ev(() => window.__closeMap());
      await run('board', () => { window.__board(); }, 30); await ev(() => window.__closeBoard());
      await run('character', () => { window.__char(); }, 30);
      await reset(); done(t, 3);
    }
    if (want('cutscenes')) {
      const t = start('cutscenes'); await setPhase('cutscenes');
      const ids = await ev(() => window.__scenes());
      for (const id of ids) { await run(id, id => { window.__cut(id); }, 240, id); await reset(); }
      done(t, ids.length);
    }
    phase = 'end'; item = '';
    const gap = await ev(() => ({ ms: Math.round(window.__sm.maxGap), at: window.__sm.gapAt }));
    if (gap.ms > FRAME_MS) fail('slow frame', `${gap.ms} ms in ${gap.at}`);
    console.log(`\n  longest frame ${gap.ms} ms (${gap.at}) · ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  } finally { await browser.close(); srv.close(); }
  if (skips.length) { console.log(`\nskipped (${skips.length}): the game had nothing to start there, not a failure`); for (const k of skips) console.log('  ' + k); }
  if (fails.length) { console.log(`\nFAILED (${fails.length})`); for (const f of fails) console.log('  ' + f); process.exit(1); }
  console.log('ok');
}

main().catch(e => { console.error(e); process.exit(1); });
