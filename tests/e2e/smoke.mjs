// End-to-end smoke test: boots the PWA in Chromium, plays a little, checks saving and offline start.
// Usage: npm run serve (port 8080) in one terminal, then: npm run e2e  [BASE_URL]
let chromium;
try { ({ chromium } = await import('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const BASE = process.argv[2] || 'http://localhost:8080/';
const fail = (m) => { console.error('FAIL:', m); process.exitCode = 1; };
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
const p = await ctx.newPage();
const errors = [];
p.on('pageerror', (e) => errors.push(e.message));
p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

await p.goto(BASE);
await p.waitForFunction(() => window.__game && navigator.serviceWorker?.controller !== undefined, null, { timeout: 10000 });
// wait for SW to install & take control
await p.evaluate(async () => { const r = await navigator.serviceWorker.ready; return !!r.active; });
await p.reload();
await p.waitForTimeout(800);
const controlled = await p.evaluate(() => !!navigator.serviceWorker.controller);
if (!controlled) fail('service worker does not control the page');

await p.mouse.click(640, 360);
await p.waitForSelector('[data-a=new]');
await p.click('[data-a=new]');
await p.click('.go');
await p.keyboard.down('d'); await p.waitForTimeout(1500); await p.keyboard.up('d');
await p.waitForTimeout(1500);
const st = await p.evaluate(() => { const s = window.__game.run; return { t: s.t, mode: window.__game.mode, x: s.p.x }; });
if (st.mode !== 'run' || st.t < 1) fail('run did not start: ' + JSON.stringify(st));
if (Math.abs(st.x) < 20) fail('keyboard movement had no effect');
// regression (v1.0): the boot screen's key listener survived a tap start, so Space (dash) jumped back to the title
await p.keyboard.press(' '); await p.keyboard.press('Enter'); await p.waitForTimeout(300);
if (await p.evaluate(() => window.__game.mode) !== 'run') fail('Space/Enter during a journey left the journey');
await p.keyboard.press('Escape');
await p.waitForSelector('[data-a=resume]');
const saved = await p.evaluate(() => !!JSON.parse(localStorage.getItem('emberwake.slot.0')).suspended);
if (!saved) fail('pausing did not store the suspended journey');

// offline: reload must still work and the journey must be resumable
await ctx.setOffline(true);
await p.reload();
await p.waitForTimeout(1200);
await p.mouse.click(640, 360);
const cont = await p.waitForSelector('[data-a=continue]', { timeout: 4000 }).catch(() => null);
if (!cont) fail('offline reload: continue button missing');
else {
  await cont.click();
  await p.waitForTimeout(500);
  const resumed = await p.evaluate(() => window.__game.mode === 'run' && window.__game.run.t > 1);
  if (!resumed) fail('offline: journey did not resume');
}
await ctx.setOffline(false);
if (errors.length) fail('console errors:\n' + errors.join('\n'));
await b.close();
console.log(process.exitCode ? 'E2E FAILED' : 'E2E OK');
