// Screenshots for checking how the city looks: the perf tour's spots plus close-ups for the things rendering changes tend to break
// (shadows up close, glow at golden hour and night, lamp pools and tower detail at a distance).
//   node tools/shots.mjs --out=/some/dir                  shoot this checkout
//   node tools/shots.mjs --root=/other/checkout --out=…   shoot another checkout (e.g. a git worktree of an older commit)
//   --only=name,name  --headed
// Math.random is seeded and time, season and weather are fixed, so two checkouts shot this way line up frame for frame
// (traffic and people can still differ where the code draws random numbers differently).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const argv = process.argv.slice(2), opt = n => argv.find(a => a.startsWith('--' + n + '='))?.split('=').slice(1).join('='), flag = n => argv.includes('--' + n);
const ROOT = path.resolve(opt('root') || path.join(path.dirname(fileURLToPath(import.meta.url)), '..'));
const OUT = path.resolve(opt('out') || 'shots');
const CHROME = process.env.CHROME || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(p => fs.existsSync(p));

// [name, query, x, z, yaw, pitch, dist, time, extra]. Golden hour is 17.5 (sun elevation ~0.12, where bloom has faded in)
const SUMMER = 'season=summer&weather=clear&time=13';
const SHOTS = [
  ['yonge-dundas', SUMMER, 360, -377, 0, .22, 9, 13],
  ['financial', SUMMER, -40, 300, 2.2, .25, 10, 13],
  ['union', SUMMER, -27, 730, 0, .22, 9, 13],
  ['skyline-aerial', SUMMER, -622, 896, .6, .45, 220, 13],
  ['harbour', SUMMER, 0, 1180, 3.1, .2, 14, 13],
  ['kensington', SUMMER, -1264, -680, 0, .22, 9, 13],
  ['north-york', SUMMER, 1407, -12948, 0, .22, 9, 13],
  ['casino', SUMMER, null, null, 0, .35, 7, 13, 'casino'],
  ['shadows-close', SUMMER, 360, -377, 1.6, .55, 5, 10],          // low morning sun, looking down at the street: car, tree and people shadows
  ['towers-far', SUMMER, -40, 300, 2.2, .08, 40, 13],             // looking along the street at towers several hundred metres out
  ['golden-downtown', SUMMER, 360, -377, 0, .22, 9, 17.5],
  ['golden-skyline', SUMMER, -622, 896, .6, .3, 220, 17.5],
  ['night-downtown', SUMMER, 360, -377, 0, .22, 9, 22],
  ['night-aerial', SUMMER, -622, 896, .6, .45, 220, 22],          // lamp pools across the city, including the 700 m edge
  ['night-street-long', SUMMER, -27, 730, 0, .05, 12, 22],        // a long street at night, lamp pools fading into the distance
  ['winter-snow', 'season=winter&weather=snow&time=13', -39, -96, 0, .22, 10, 13],
  ['people-close', SUMMER, 360, -377, 2.6, .12, 2.4, 13],         // the player up close: skin, hair and clothes textures
];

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
  await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });
  await page.evaluateOnNewDocument(SEED);
  const errs = [];
  page.on('pageerror', e => errs.push(e.message));
  let chars;
  const charsDone = new Promise(r => { chars = r; });
  page.on('console', m => { if (m.text().startsWith('CHARS')) chars(); });
  await page.goto(`http://127.0.0.1:${port}/?test&${query}`, { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction('window.__perf&&window.__tp', { timeout: 120000 });
  await Promise.race([charsDone, new Promise(r => setTimeout(r, 30000))]);
  if (errs.length) throw new Error('page errors: ' + errs.join(' | '));
  await page.evaluate(() => window.__perf.lockPR(1));
  return page;
}

async function shoot(page, s) {
  const [name, , x, z, yaw, pitch, dist, time, extra] = s;
  await page.evaluate(({ x, z, yaw, pitch, dist, time, extra }) => {
    window.__G.time = time;
    if (extra === 'casino') { window.__enter(window.__doors().find(([id]) => /casino|lucky/i.test(id))[0]); return; }
    window.__tp(x, z, yaw, pitch, dist);
  }, { x, z, yaw, pitch, dist, time, extra });
  if (extra === 'casino') await page.waitForFunction('window.__perf.IN', { timeout: 15000 });
  await page.evaluate(async t => {
    const wait = ms => new Promise(r => setTimeout(r, ms));
    for (let k = 0; k < 4; k++) { window.__step(30); window.__G.time = t; await wait(250); } // streaming, traffic and people catch up; hold the clock
  }, time);
  if (extra === 'casino') await page.evaluate(({ yaw, pitch, dist }) => window.__cam(yaw, pitch, dist), { yaw, pitch, dist });
  await page.evaluate(async t => { window.__G.time = t; await new Promise(r => setTimeout(r, 600)); }, time); // temporal effects (shafts, auto exposure) settle
  await page.screenshot({ path: path.join(OUT, name + '.png') });
  if (extra === 'casino') await page.evaluate(() => window.__exit());
}

async function main() {
  if (!CHROME) throw new Error('Chrome not found: set CHROME=/path/to/chrome');
  fs.mkdirSync(OUT, { recursive: true });
  const only = opt('only')?.split(','), shots = SHOTS.filter(s => !only || only.includes(s[0]));
  const srv = await serve(), port = srv.address().port;
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: !flag('headed'), protocolTimeout: 300000,
    args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
  try {
    for (const q of [...new Set(shots.map(s => s[1]))]) {
      const page = await openGame(browser, port, q);
      for (const s of shots.filter(s => s[1] === q)) { process.stdout.write(`  ${s[0].padEnd(20)}`); await shoot(page, s); console.log('ok'); }
      await page.close();
    }
  } finally { await browser.close(); srv.close(); }
  console.log(`  ${shots.length} shots in ${OUT}`);
}

main().catch(e => { console.error(e); process.exit(1); });
