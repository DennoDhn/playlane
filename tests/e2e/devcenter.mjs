// End-to-end test of the Developer Control Center in a real browser: every tab, real actions through the UI,
// UI sync, pause/step/speed, undo, system check, persistence after reload and isolation of regular saves.
// Usage: npm run serve (port 8080), then: npm run e2e:dev [BASE_URL] [--mobile]
let chromium, devices;
try { ({ chromium, devices } = await import('playwright')); } catch { ({ chromium, devices } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const args = process.argv.slice(2);
const BASE = (args.find((a) => a.startsWith('http')) || 'http://localhost:8080/').replace(/\/?$/, '/');
const mobile = args.includes('--mobile');
let failed = 0;
const check = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) failed++; };
const b = await chromium.launch();
const ctx = await b.newContext(mobile ? { ...devices['iPhone 13'], locale: 'de-DE' } : { viewport: { width: 1280, height: 800 }, locale: 'de-DE' });
const p = await ctx.newPage();
const errors = [];
p.on('pageerror', (e) => errors.push(e.message));
p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const ev = (f, a) => p.evaluate(f, a);
const click = (sel) => (mobile ? p.tap(sel) : p.click(sel));
const tab = async (t) => { await click(`.dc-tabs [data-t=${t}]`); await p.waitForTimeout(250); };

// a regular save that must never change
await p.goto(BASE + 'index.html?nosw');
await ev(() => { localStorage.clear(); localStorage.setItem('emberwake.slot.0', JSON.stringify({ v: 2, name: 'Regulär', dust: 1234, talents: {}, unlocks: { lanterns: ['wisp'], gloom: 0 }, codex: { glyphs: [], relics: [], enemies: {}, lore: [] }, achievements: {}, stats: { runs: 7, wins: 1, kills: 0, embers: 0, maxStage: 0, maxLevel: 0, playTime: 0 }, history: [], last: null, suspended: null })); });
const reg0 = await ev(() => localStorage.getItem('emberwake.slot.0'));

await p.goto(BASE + 'index.html?nosw&dev=1');
await p.waitForTimeout(1000);
await click('#ui'); await p.waitForSelector('[data-a=new]');
await click('.devbtn'); await p.waitForSelector('.dc');
for (const t of ['state', 'content', 'sim', 'inspect', 'perf', 'saves', 'check', 'quick']) { await tab(t); check(await p.locator('.dc-main *').count() > 3, `Tab ${t} rendert Inhalt`); }

// quick action with parameters → real run
await click('.dc-tile:has(b:text-is("Neue Test-Reise"))');
await click('.dc-quickform .go'); await p.waitForTimeout(800);
check(await ev(() => window.__game.mode) === 'run', 'Schnellaktion startet echte Reise');
await ev(() => window.__dev.exec('player.god', { on: true }));

// value editor → state + HUD
await tab('state');
await click('.dc-val[data-f=glimmer]'); await p.fill('.dc-val input', '555'); await p.keyboard.press('Enter'); await p.waitForTimeout(500);
check(await ev(() => window.__game.run.p.glimmer) === 555, 'Wert-Editor setzt Glimmer');
check((await p.textContent('.gl')).trim() === '555', 'HUD zeigt neuen Wert');
await p.selectOption('.dc-card[data-id="glyph.add"] select', 'lance'); await click('.dc-card[data-id="glyph.add"] .go'); await p.waitForTimeout(300);
check(await ev(() => window.__game.run.p.glyphs.some((g) => g.id === 'lance')), 'Glyphe über Karte hinzugefügt');
check(await p.locator('.dc-build .dc-item').count() === 2, 'Build-Editor aktualisiert');

// simulation control
await tab('sim');
await click('.dc-transport .pp'); await p.waitForTimeout(250);
const t1 = await ev(() => window.__game.run.t); await p.waitForTimeout(400);
check(t1 === await ev(() => window.__game.run.t), 'Pause hält Simulation an');
await click('.dc-transport .st10'); await p.waitForTimeout(150);
check(Math.abs(await ev(() => window.__game.run.t) - t1 - 10 / 60) < 1e-6, 'Einzelschritte exakt 10 × 1/60 s');
await click('.dc-transport .pp'); await click('.speed [data-v="4"]');
const ta = await ev(() => window.__game.run.t); await p.waitForTimeout(1000);
check(await ev(() => window.__game.run.t) - ta > 1.6, 'Zeitfaktor ×4 beschleunigt');
await click('.speed [data-v="1"]');
await click('.dc-transport [data-ff="30"]'); await p.waitForTimeout(500);
const ff = await ev(() => window.__dev.log.filter((e) => e.data?.id === 'sim.forward').pop()?.msg || '');
check(/^Zeit vorspulen: \+30/.test(ff), 'Vorspulen 30 s: ' + ff);

// content + undo
await tab('content');
await click('.dc-card[data-id="boss.spawn"] .go'); await p.waitForTimeout(400);
check(await ev(() => !!window.__game.run.boss), 'Wächter erscheint');
await click('.dc-head .undo'); await p.waitForTimeout(400);
check(await ev(() => !window.__game.run.boss), 'Rückgängig entfernt Wächter');

// destructive actions need confirmation
await tab('saves');
await click('.dc-card[data-id="save.factoryReset"] .go'); await p.waitForSelector('.dc-confirm');
await click('.dc-confirm .no'); await p.waitForTimeout(200);
check(await ev(() => window.__game.profile.testSave === true), 'Abbrechen führt nichts aus; Profil als Test markiert');
await click('.dc-card[data-id="save.snapshot"] .go'); await p.waitForTimeout(300);
check(await p.locator('.dc-snaps .dc-catrow').count() === 1, 'Snapshot gelistet');

// inspector & performance contain only real values
await tab('inspect'); await p.fill('.rawq', 'p.glimmer'); await p.waitForTimeout(200);
check((await p.textContent('.dc-raw')).includes('p.glimmer'), 'Rohzustand durchsuchbar');
await tab('perf'); await p.waitForTimeout(700);
const perf = await p.textContent('.dc-metrics');
check(!/undefined|NaN/.test(perf), 'Leistungsdaten ohne undefined/NaN');

// system check
await tab('check'); await click('.dc-check .go');
await p.waitForFunction(() => !document.querySelector('.dc-check .go').disabled, null, { timeout: 120000 });
const fails = await ev(() => [...document.querySelectorAll('.dc-check .cr.fail')].map((x) => x.textContent));
check(fails.length === 0, 'Systemprüfung ohne Fehlschläge ' + fails.join(' | '));

// persistence and isolation
const dust = await ev(() => window.__game.profile.dust);
await ev(() => window.__game.suspendRun());
await p.reload(); await p.waitForTimeout(1000);
check(await ev((d) => window.__game.profile.dust === d && window.__game.profile.testSave && !!window.__game.profile.suspended, dust), 'Test-Stand nach Neustart erhalten');
check(await ev(() => localStorage.getItem('emberwake.slot.0')) === reg0, 'Regulärer Spielstand unverändert');
await ev(() => localStorage.setItem('emberwake.devmode', '0'));
await p.goto(BASE + 'index.html?nosw'); await p.waitForTimeout(800);
check(await ev(() => window.__game.profile.name === 'Regulär' && !window.__dev && !document.querySelector('.devbtn')), 'Regulärer Modus ohne Entwicklerwerkzeuge');

check(errors.length === 0, 'keine Konsolenfehler ' + errors.join(' | '));
await b.close();
console.log(failed ? `DEV E2E FAILED (${failed})` : 'DEV E2E OK');
process.exitCode = failed ? 1 : 0;
