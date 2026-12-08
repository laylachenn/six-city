// Smoke test: drives the whole game in Chrome and fails on anything that breaks, a page error above all.
//   npm run smoke               everything (~2-3 min)
//   npm run smoke -- --only=grid,interiors,missions,favours,events,races,vehicles,chutes,winter,ui,cutscenes
//   npm run smoke -- --headed   watch it run · --only=finish --trace=h3,r3  every autopilot move for those missions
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
// a step's text that sends you to a person: someone has to be standing there (the step's meet)
const SENDS_TO = /\b(to|find|meet|pick up|check in with)\s+(the\s+)?(Rosie|Dez|Architect|Nadia|Jay|Rosie's cousin|fence|contact|reporter|buyer|client)\b/i;
// --software (on by default in CI, which has no GPU): render with SwiftShader and report the longest frame instead of failing on it
const SOFTWARE = flag('software') || !!process.env.CI;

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
  // mission autopilot: one nudge toward finishing the current step, the way a player would get there
  W.__auto=()=>{const M=W.__ms&&W.__ms(),G=W.__G;if(W.__CUT&&W.__CUT())W.__endCut();if(!M)return{done:true};
    G.hp=100;G.heat=0;G.evade=0;if(G.car&&G.car.hp>0)G.car.hp=Math.max(G.car.hp,100); // you and your car can't go down: teleporting can land you in a crash
    const s=M.def.steps[M.i]||{},R=M.refs||{};let text='',tg=null;try{text=String(s.text?s.text(M):s.lab||'');}catch(e){}
    if(R.tgt&&typeof R.tgt.hp==='number'&&W.__cars.includes(R.tgt))R.tgt.hp=0; // a chase: the target's wrecked
    const mine=R.car&&W.__cars.includes(R.car)&&R.car.hp>0?R.car:null,key=M.def.id+':'+M.i;
    const into=c=>{if(G.car)W.__toggleCar();W.__tp(c.x+2.2,c.z,0,.22,9);W.__toggleCar();};
    // the mission's own car (steal it, get back in it), or any car when the step asks for one
    if(mine&&G.car!==mine&&(s.needCar||/\\b(steal|get in|get back in|take)\\b/i.test(text))){into(mine);return{done:false,key,text,act:'into its car'};}
    if(!G.car&&!mine&&!(W.__IN&&W.__IN())&&(/\\b(get|grab|steal|jack|need)\\b[^.—]*\\b(car|ride|wheels)\\b/i.test(text)||/\\b(drive|race|checkpoint|get back in)\\b/i.test(text))){
      const c=W.__cars.filter(q=>!q.T.tram&&!q.boat&&!q.heli&&!q.bike&&q.hp>0&&q.mode!=='player').sort((a,b)=>Math.hypot(a.x-W.__dbg.player.x,a.z-W.__dbg.player.z)-Math.hypot(b.x-W.__dbg.player.x,b.z-W.__dbg.player.z))[0];
      if(c){into(c);return{done:false,key,text,act:'into a car'};}}
    try{tg=s.target?s.target(M):null;}catch(e){}
    // teleporting re-places the pedestrians (and would bring a fight's fallen back), so only when it's a fair way off
    const P=W.__dbg.player,pressE=/\\bE\\b|press e|talk to/i.test(text),far=tg&&Number.isFinite(tg[0])&&Math.hypot((G.car||P).x-tg[0],(G.car||P).z-tg[1])>(pressE?1.2:2.5);
    const inside=W.__IN&&W.__IN();
    // leaving a building: what walking back out of its door does
    {let tgx=null;try{tgx=s.target?s.target(M):null;}catch(e){}const ex=inside&&W.__dbg.IN&&W.__dbg.IN.spots.exit;
     if(inside&&((ex&&tgx&&Math.hypot(tgx[0]-ex[0],tgx[1]-ex[1])<.5)||/\\b(get out|leave|walk out|back down|head out|exit)\\b/i.test(text))){W.__exit();return{done:false,key,text,act:'out the door'};}}
    // a boat step: board the nearest boat
    if(/\\bboat\\b/i.test(text)&&!(G.car&&G.car.boat)&&!inside){const B=W.__HB().boats;let bi=-1,bd=1e9;B.forEach((b,i)=>{const d=Math.hypot(b.x-P.x,b.z-P.z);if(d<bd){bd=d;bi=i;}});
      if(bi>=0){if(G.car)W.__toggleCar();W.__boat(bi);return{done:false,key,text,act:'onto a boat'};}}
    // a door: walking in is what E there does
    if(tg&&!inside&&/yellow door|walk in|\\bE\\b at/i.test(text)){const d=W.__doors().find(q=>Math.hypot(q[1][0]-tg[0],q[1][1]-tg[1])<3);
      if(d){if(G.car)W.__toggleCar();W.__enter(d[0]);return{done:false,key,text,act:'through the door'};}}
    if(far){if(inside)W.__mv(tg[0],tg[1]);else{if(G.car){G.car.vx=G.car.vz=0;}W.__tp(tg[0],tg[1],0,.22,9);}}
    // doors, counters and people: press E once there
    if(tg&&pressE&&!G.car){W.__step(2);try{W.__interact();}catch(e){}}
    // a fight's wave goes down after any teleport: __tp re-places the pedestrians, which would stand the fallen back up
    if(W.__killGang)W.__killGang();
    return{done:false,key,text,act:tg?'to the target':'wait'};};
  W.__nan=()=>{const bad=[],P=W.__dbg&&W.__dbg.player;const chk=(w,o,ks)=>{if(o)for(const k of ks)if(typeof o[k]==='number'&&!Number.isFinite(o[k]))bad.push(w+'.'+k);};
    chk('player',P,['x','y','z','th']);chk('car',W.__G&&W.__G.car,['x','z','vx','vz']);(W.__peds||[]).forEach((p,i)=>chk('ped'+i,p,['x','z']));return bad;};}`;

async function main() {
  if (!CHROME) throw new Error('Chrome not found: set CHROME=/path/to/chrome');
  const only = opt('only')?.split(','), want = n => !only || only.includes(n);
  const srv = await serve(), port = srv.address().port;
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: !flag('headed'), protocolTimeout: 600000,
    args: [...(SOFTWARE ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist']), '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--autoplay-policy=no-user-gesture-required'] });
  const fails = [], skips = [], t0 = Date.now();
  let phase = 'load', item = '';
  const fail = (what, msg) => { fails.push(`${phase}${item ? ' · ' + item : ''}: ${what}: ${msg}`); };
  try {
    const page = await browser.newPage();
    await page.setViewport(SOFTWARE ? { width: 320, height: 180 } : { width: 1280, height: 720 }); // software rendering pays per pixel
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
      if (W.__G.tram) { W.__G.tram.speed = 0; W.__toggleCar(); } // off the streetcar, or its ride pulls you back to it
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
      // entering fades for 650 ms of real time before you're inside: wait for it, or the next door's entry piles up behind it
      for (const id of doors) {
        await ev(id => { window.__enter(id); }, id); item = id;
        try { await page.waitForFunction('window.__IN()', { timeout: SOFTWARE ? 30000 : 4000, polling: 50 }); } catch { fail('door', "didn't get inside"); continue; }
        await run(id, () => {}, 60); await ev(() => { if (window.__IN()) window.__exit(); });
      }
      // the staff and customers inside are borrowed from the street crowd: after all those doors, they're all back out
      item = '';
      const gone = await ev(() => window.__peds.filter((p, k) => k > 0 && !p.copPed && p.hidden).length);
      if (gone) fail('crowd', `${gone} pedestrians never came back out of the interiors`);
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
    if (want('finish')) {
      // play each mission to the end with the autopilot: passed, failed (with the game's reason) or stuck (on which step)
      const t = start('finish'); await setPhase('finish'); console.log('');
      const trace = opt('trace');
      const list = (await ev(() => window.__dbg.MISSIONS.map(m => [m.id, m.title]))).filter(([id]) => !trace || trace.split(',').includes(id));
      const res = { passed: 0, failed: [], stuck: [] }, meetFails = [];
      for (const [id, title] of list) {
        item = id;
        const before = await ev(id => { window.__G.note = ''; window.__G.cash = Math.max(window.__G.cash, 50000); window.__mission(id); const M = window.__ms(); return { cash: window.__G.cash, started: !!M }; }, id);
        if (!before.started) { res.failed.push(`${id} (${title}): didn't start`); continue; }
        let last = '', same = 0, st = null, it = 0, seen = '';
        for (; it < 150; it++) {
          // a step that sends you to someone: they're there. The autopilot lands right on the target, which can't tell,
          // so walk up from 45 m out first, the way a player arrives, and look for them by the target
          const m = await ev(() => window.__meet());
          if (m && `${m.id}:${m.i}` !== seen) {
            seen = `${m.id}:${m.i}`;
            if (!m.meet && SENDS_TO.test(m.text)) meetFails.push(`${m.id} step ${m.i} "${m.text}": names someone, but nobody waits there (no meet)`);
            else if (m.meet && m.t && !(await ev(() => window.__IN()))) {
              await ev(t => { window.__tp(t[0] + 45, t[1], 0, .22, 9); }, m.t); await ev(() => window.__sim(60));
              const w = await ev(() => window.__meet());
              const near = w && w.ped ? Math.hypot(w.ped.x - m.t[0], w.ped.z - m.t[1]) : Infinity;
              if (near >= 12) meetFails.push(`${m.id} step ${m.i} "${m.text}": nobody waiting (${w && w.ped ? `${near | 0} m off` : 'no one cast'})`);
            }
          }
          st = await ev(() => window.__auto());
          if (trace) console.log(`        ${it} ${st.act || 'done'} · ${(st.text || '').slice(0, 80)} · ${await ev(() => { const P = window.__dbg.player, c = window.__G.car; return `at ${P.x | 0},${P.z | 0}${c ? ' in ' + c.T.name + ' v' + Math.hypot(c.vx, c.vz).toFixed(1) : ''}${window.__IN() ? ' inside' : ''}`; })}`);
          if (st.done) break;
          same = st.key === last ? same + 1 : 0; last = st.key;
          if (st.act === 'through the door') { try { await page.waitForFunction('window.__IN()', { timeout: SOFTWARE ? 30000 : 4000, polling: 50 }); } catch {} }
          if (same === 8 || same === 20) await ev(() => { if (window.__G.car) window.__toggleCar(); }); // some steps want you on foot
          if (same >= 40) { st.fight = await ev(() => JSON.stringify(window.__fight && window.__fight())); break; }
          await ev(() => window.__sim(60));
        }
        const out = await ev(id => ({ done: window.__save.done.includes(id), note: window.__G.note || '', live: !!window.__ms() }), id);
        const line = `${id} (${title})`;
        if (out.done) { res.passed++; console.log(`      ✓ ${line}  ${it} s`); }
        else if (out.live) { res.stuck.push(`${line}: stuck on "${st.text.slice(0, 110)}" (${st.act}${st.fight && st.fight !== 'null' ? ', fight ' + st.fight : ''})`); console.log(`      … ${line}  stuck on "${st.text.slice(0, 90)}" (${st.act}${st.fight && st.fight !== 'null' ? ', fight ' + st.fight : ''})`); }
        else { res.failed.push(`${line}: ${out.note}`); console.log(`      ✗ ${line}  ${out.note}`); }
        await reset();
      }
      item = '';
      process.stdout.write(`  ${'finish'.padEnd(11)}`); done(t, list.length);
      console.log(`              passed ${res.passed}/${list.length}${res.failed.length ? ` · failed ${res.failed.length}` : ''}${res.stuck.length ? ` · stuck ${res.stuck.length}` : ''}`);
      for (const f of meetFails) { console.log(`      ✗ ${f}`); fails.push(`finish · ${f}`); }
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
        ['ferry: board and sail', () => { window.__G.cash = Math.max(window.__G.cash, 100); const r = window.__fboard(); return r === true ? 0 : 'no ferry boarded (' + r + ')'; }], // the fare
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
    if (gap.ms > FRAME_MS && !SOFTWARE) fail('slow frame', `${gap.ms} ms in ${gap.at}`);
    console.log(`\n  longest frame ${gap.ms} ms (${gap.at})${SOFTWARE ? ' [software rendering: not checked]' : ''} · ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  } finally { await browser.close(); srv.close(); }
  if (skips.length) { console.log(`\nskipped (${skips.length}): the game had nothing to start there, not a failure`); for (const k of skips) console.log('  ' + k); }
  if (fails.length) { console.log(`\nFAILED (${fails.length})`); for (const f of fails) console.log('  ' + f); process.exit(1); }
  console.log('ok');
}

main().catch(e => { console.error(e); process.exit(1); });
