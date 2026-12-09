// The head mouse on real pages of the fdroid build, in Chromium with its built-in fake camera.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { execFileSync } = require('node:child_process');
const ROOT = path.resolve(__dirname, '..');
const PW = process.env.MINIMAL_PLAYWRIGHT || '/Users/luke/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright-core';
const CHROME = process.env.MINIMAL_CHROME || '/Users/luke/Library/Caches/ms-playwright/chromium-1228/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing';
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml' };

let browser, server, base;
test.before(async () => {
  execFileSync('python3', ['tools/build.py', '--variant', 'fdroid', '--no-zip'], { cwd: ROOT, stdio: 'ignore' });
  execFileSync('python3', ['tools/build.py', '--no-zip'], { cwd: ROOT, stdio: 'ignore' });
  server = http.createServer((q, r) => {
    const f = path.join(ROOT, 'build', decodeURIComponent(new URL(q.url, 'http://x').pathname));
    fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': mime[path.extname(f)] || 'application/octet-stream' }); r.end(d); });
  });
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${server.address().port}`;
  browser = await require(PW).chromium.launch({ executablePath: CHROME, headless: true, args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
});
test.after(async () => { await browser?.close(); server?.close(); });

async function open(build, game, access) {
  const ctx = await browser.newContext({ viewport: { width: 900, height: 700 }, permissions: ['camera'] });
  ctx.setDefaultTimeout(8000);
  if (access) await ctx.addInitScript(a => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('lukesteuber.minimal.shared:minimal-access.v1:default', JSON.stringify(a)); } }, access);
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(`${base}/${build}/games/${game}/index.html`);
  await page.waitForFunction(() => document.body.dataset.controlFrame || document.getElementById('input'));
  return { ctx, page, errors };
}
const turnOn = page => page.evaluate(() => { const s = document.getElementById('head-mouse-on'); if (s.tagName === 'SELECT') { s.value = 'on'; s.dispatchEvent(new Event('change')); } else s.click(); });

test('a framed game offers the head mouse under Look and hold, and it drives the frame\'s pointer', async () => {
  const { ctx, page, errors } = await open('html-fdroid', 'akari', { mode: 'look', look: 'pointer', hold: 800, speed: 'normal' });
  await page.waitForFunction(() => window.HeadMouse && HeadMouse.state.host === 'frame');
  assert.equal(await page.evaluate(() => document.querySelector('[data-head-mouse="on"]').hidden), false);
  // No camera before a press.
  assert.equal(await page.evaluate(() => HeadMouse.state.phase), 'off');
  assert.equal(await page.evaluate(() => !!document.querySelector('video.hm-video')), false);
  // Turned on from an open Settings sheet: the sheet closes (as for Calibrate) so the picking panel is not behind it.
  const sheet = await page.evaluate(() => { const d = document.querySelector('[data-head-mouse="on"]').closest('dialog'); if (d && !d.open) d.showModal(); return !!d; });
  await turnOn(page);
  if (sheet) assert.equal(await page.evaluate(() => document.querySelector('[data-head-mouse="on"]').closest('dialog').open), false);
  await page.waitForFunction(() => HeadMouse.state.phase === 'picking' && HeadMouse.state.stats.frames > 5);
  await page.evaluate(() => { window.__moves = []; addEventListener('pointermove', e => __moves.push([e.clientX, e.clientY, e.pointerType])); });
  await page.evaluate(() => { const c = HeadMouse.autoSpot() || { x: 160, y: 120 }; HeadMouse.lockAt(c.x, c.y); });
  await page.waitForFunction(() => HeadMouse.state.phase === 'running' && window.__moves.length > 10);
  const moves = await page.evaluate(() => __moves.slice(-3));
  assert.ok(moves.every(m => m[2] === 'mouse'));
  assert.equal(await page.evaluate(() => window.__access && __access.state.phase), 'pointer', 'Look and hold stays on Pointer');
  // Off stops the camera.
  await page.evaluate(() => { const s = document.getElementById('head-mouse-on'); s.value = 'off'; s.dispatchEvent(new Event('change')); });
  assert.equal(await page.evaluate(() => HeadMouse.state.phase), 'off');
  assert.equal(await page.evaluate(() => { const v = document.querySelector('video.hm-video'); return !v.srcObject; }), true);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('with Access off the head mouse stays out of sight; the setting is shared by every game', async () => {
  const { ctx, page } = await open('html-fdroid', 'towers', null);
  await page.waitForFunction(() => window.HeadMouse && HeadMouse.state.host === 'frame');
  assert.equal(await page.evaluate(() => document.querySelector('[data-head-mouse="on"]').hidden), true);
  await page.evaluate(() => localStorage.setItem('minimal-headmouse.v1', JSON.stringify({ on: true, moves: 'small' })));
  // Another game reads the same choice (adapters/bootstrap.js keeps it outside each game's own storage in this build).
  await page.goto(`${base}/html-fdroid/games/akari/index.html`);
  await page.waitForFunction(() => window.HeadMouse && HeadMouse.state.host === 'frame');
  assert.deepEqual(await page.evaluate(() => [HeadMouse.state.on, HeadMouse.state.moves, HeadMouse.state.phase]), [true, 'small', 'off']);
  await ctx.close();
});

test('a camera game offers the head mouse beside its own Look with, and its dwell follows it', async () => {
  const { ctx, page, errors } = await open('html-fdroid', 'glance', null);
  await page.waitForFunction(() => window.HeadMouse && HeadMouse.state.host === 'game');
  assert.equal(await page.evaluate(() => document.querySelector('[data-head-mouse="on"]').hidden), false);
  await turnOn(page);
  await page.waitForFunction(() => HeadMouse.state.phase === 'picking' && HeadMouse.state.stats.frames > 5);
  await page.evaluate(() => { const c = HeadMouse.autoSpot() || { x: 160, y: 120 }; HeadMouse.lockAt(c.x, c.y); });
  await page.waitForFunction(() => HeadMouse.state.phase === 'running' && HeadMouse.state.point);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('the full build has no head mouse', async () => {
  const { ctx, page } = await open('html', 'akari', { mode: 'look', look: 'pointer', hold: 800, speed: 'normal' });
  await page.waitForTimeout(500);
  assert.equal(await page.evaluate(() => !!window.HeadMouse || !!document.querySelector('[data-head-mouse]')), false);
  await ctx.close();
});
