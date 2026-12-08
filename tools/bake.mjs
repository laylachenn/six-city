// Bakes assets/bake.bin: the answers to the slow yes/no tests in some build steps (bakeStep in src/game/01-core.js: is this spot
// on the sidewalk, clear of buildings...), worked out ahead of time so the page reads them instead of testing at every load. The
// steps run in the real game, in Chrome, so there is one copy of the code: the page opens with ?bake, runs every test itself and
// hands over the answers (packed like the map, src/mapcodec.js).
// Run it after node tools/build-map.mjs, and after changing a baked step (bump its version, the v in bakeStep, too).
// Without a bake, or with one made for another map or an older version of a step, the page builds those steps itself.
//
//   node tools/bake.mjs           bake
//   node tools/bake.mjs --check   build every step in the page and compare it with the bake (fails if any differs)
import fs from 'fs';
import path from 'path';
import http from 'http';
import zlib from 'zlib';
import { fileURLToPath } from 'url';
import puppeteer from 'puppeteer-core';
import { pack } from '../src/mapcodec.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'assets/bake.bin');
const CHECK = process.argv.includes('--check'), SOFTWARE = process.argv.includes('--software') || !!process.env.CI;
const CHROME = process.env.CHROME || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(p => fs.existsSync(p));

function serve() {
  const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.gltf': 'model/gltf+json', '.glb': 'model/gltf-binary', '.svg': 'image/svg+xml' };
  const srv = http.createServer((req, res) => {
    const u = decodeURIComponent(new URL(req.url, 'http://x').pathname), f = path.join(ROOT, u === '/' ? 'index.html' : u);
    if (!f.startsWith(ROOT)) { res.writeHead(403).end(); return; }
    fs.readFile(f, (e, b) => { if (e) { res.writeHead(404).end(); return; } res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }).end(b); });
  });
  return new Promise(r => srv.listen(0, '127.0.0.1', () => r(srv)));
}

async function main() {
  if (!CHROME) throw new Error('Chrome not found: set CHROME=/path/to/chrome');
  const srv = await serve();
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, protocolTimeout: 600000,
    args: [...(SOFTWARE ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist']), '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 640, height: 360 });
    const errs = []; page.on('pageerror', e => errs.push(e.message));
    await page.goto(`http://127.0.0.1:${srv.address().port}/?${CHECK ? 'bakecheck' : 'bake'}`, { timeout: 300000 });
    await page.waitForFunction('window.__bootDone', { timeout: 600000, polling: 200 });
    if (errs.length) throw new Error('page errors: ' + errs.join(' | '));
    if (CHECK) {
      const res = await page.evaluate(() => window.__bakeCheck), bad = Object.entries(res).filter(([, v]) => v !== 'ok');
      for (const [k, v] of Object.entries(res)) console.log(`  ${k.padEnd(14)} ${v}`);
      if (!Object.keys(res).length) throw new Error('no baked steps ran');
      if (bad.length) { console.log(`\n${bad.length} step(s) differ from assets/bake.bin: run node tools/bake.mjs`); process.exitCode = 1; }
      else console.log('\nassets/bake.bin matches');
      return;
    }
    const bake = await page.evaluate(() => window.__bake);
    const gz = zlib.gzipSync(pack(bake), { level: 9 });
    fs.writeFileSync(OUT, gz);
    for (const [k, s] of Object.entries(bake.steps)) console.log(`  ${k.padEnd(14)} v${s.v} · ${s.n} answers`);
    console.log(`assets/bake.bin ${(gz.length / 1e3).toFixed(0)} kB for map ${bake.map}`);
  } finally { await browser.close(); srv.close(); }
}
main().catch(e => { console.error(e); process.exit(1); });
