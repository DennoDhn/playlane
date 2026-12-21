// "Vollständige Systemprüfung": automated checks of the real game systems.
// Everything that could touch saves runs on sandbox states and inside the isolated namespace
// "emberwake.diag", which is wiped afterwards. Regular saves are fingerprinted before and after.
import { createRun, serializeRun, deserializeRun, ensureRuntime, xpNeeded, DT, setupStage } from '../sim/state.js';
import { step } from '../sim/update.js';
import { botInput, botResolve } from '../sim/bot.js';
import { gainXp, heal, spawnPickup, killEnemy, spawnEnemy } from '../sim/combat.js';
import { buyItem, merchantStock, shrineChoose, resolve, makePathOptions } from '../sim/choices.js';
import { lightBrazier, triggerTimedEvent, midnight } from '../sim/director.js';
import { defaultProfile, migrateProfile, exportProfile, importProfile, PROFILE_VERSION, GAME_VERSION } from '../save/profile.js';
import { applyRunToProfile, buyTalent, refundTalents, checkAchievements } from '../save/meta.js';
import { saveSlot, loadSlot, withNamespace, rawKeys, rawGet, REGULAR_NS, devWrite, getNamespace } from '../save/storage.js';
import { validateProfile, LEGACY_SAMPLES } from '../save/validate.js';
import { checkRunInvariants } from './invariants.js';
import { DevAPI, ACTIONS, makeSandboxHost } from './api.js';
import { hashString } from '../core/rng.js';

const DIAG_NS = 'emberwake.diag';
export const STATUS = { pass: 'Bestanden', warn: 'Warnung', fail: 'Fehlgeschlagen', na: 'Nicht überprüfbar' };

function play(s, seconds, bot = true) {
  ensureRuntime(s);
  const end = s.t + seconds;
  let guard = 0;
  while (s.t < end && s.phase !== 'dead' && s.phase !== 'victory' && guard++ < seconds * 200) {
    if (s.pause) { botResolve(s); continue; }
    step(s, bot ? botInput(s, 1) : { mx: 0, my: 0 }, DT);
    s._fx.length = 0;
  }
  return s;
}
const regularFingerprint = () => hashString(rawKeys(REGULAR_NS + '.').filter((k) => !k.startsWith('emberwake.dev.') && !k.startsWith(DIAG_NS)).map((k) => k + '=' + rawGet(k)).join('\n'));

/**
 * @param {object} o  { env: 'browser'|'node', game?, onProgress?(done,total,result) }
 * @returns report { version, date, env, results: [{group,name,status,detail,ms}], summary }
 */
export async function runSystemCheck(o = {}) {
  const env = o.env || (typeof window !== 'undefined' ? 'browser' : 'node');
  const results = [];
  const checks = [];
  const add = (group, name, fn) => checks.push({ group, name, fn });
  const browserOnly = (fn) => (env === 'browser' ? fn : () => ({ status: 'na', detail: 'nur im Browser prüfbar' }));
  const fp0 = regularFingerprint();

  // ---------------- engine ----------------
  add('Spielengine', 'Neue Reise ist konsistent', () => {
    const s = ensureRuntime(createRun({ seed: 1 }));
    const p = checkRunInvariants(s);
    return p.length ? { status: 'fail', detail: p.join('; ') } : { status: 'pass', detail: `Seed 1, ${s.br.length} Feuerschalen, ${s.ev.length} Ereignisse` };
  });
  add('Spielengine', 'Determinismus (gleicher Seed = gleicher Ablauf)', () => {
    const a = play(createRun({ seed: 42 }), 45), b = play(createRun({ seed: 42 }), 45);
    return serializeRun(a) === serializeRun(b) ? { status: 'pass', detail: `45 s, ${a.stats.kills} Kills identisch` } : { status: 'fail', detail: 'Zustände weichen ab' };
  });
  add('Spielengine', 'Fortsetzen nach Speichern ist bit-genau', () => {
    const a = play(createRun({ seed: 7 }), 30);
    const b = deserializeRun(JSON.parse(serializeRun(a)));
    play(a, 20); play(b, 20);
    return serializeRun(a) === serializeRun(b) ? { status: 'pass', detail: '30 s + 20 s' } : { status: 'fail', detail: 'Abweichung nach Fortsetzen' };
  });
  add('Spielengine', '3 Minuten Autopilot ohne Inkonsistenz', () => {
    const s = createRun({ seed: 3, talents: { b_hp: 5, k_might: 5 } });
    let worst = [];
    for (let i = 0; i < 18; i++) { play(s, 10); const p = checkRunInvariants(s); if (p.length) { worst = p; break; } }
    return worst.length ? { status: 'fail', detail: worst.join('; ') } : { status: 'pass', detail: `t=${s.t.toFixed(0)} s, Stufe ${s.p.level}, ${s.stats.kills} Kills, Phase ${s.phase}` };
  });

  // ---------------- resources ----------------
  add('Ressourcen', 'Erfahrung → Stufenaufstieg', () => {
    const s = ensureRuntime(createRun({ seed: 2 }));
    const need = s.p.xpNext;
    gainXp(s, need / s.S.xp + 0.01);
    return s.p.level === 2 && s.pendingLevels === 1 && s.p.xpNext === xpNeeded(2) ? { status: 'pass', detail: `${need} Glut für Stufe 2` } : { status: 'fail', detail: `Stufe ${s.p.level}, offen ${s.pendingLevels}` };
  });
  add('Ressourcen', 'Heilung begrenzt auf Maximum', () => {
    const s = ensureRuntime(createRun({ seed: 2 }));
    s.p.hp = 10; heal(s, 1e6);
    return s.p.hp === s.S.maxHp ? { status: 'pass', detail: `${s.S.maxHp}` } : { status: 'fail', detail: `hp ${s.p.hp}` };
  });
  add('Ressourcen', 'Glimmer aufsammeln', () => {
    const s = ensureRuntime(createRun({ seed: 2 }));
    spawnPickup(s, 'glim', s.p.x, s.p.y, 5);
    step(s, { mx: 0, my: 0 }, DT);
    return s.p.glimmer === Math.round(5 * s.S.glimmer) ? { status: 'pass', detail: `+${s.p.glimmer}` } : { status: 'fail', detail: `Glimmer ${s.p.glimmer}` };
  });
  add('Ressourcen', 'Händler: Kauf zieht Glimmer ab, ohne Geld kein Kauf', () => {
    const s = ensureRuntime(createRun({ seed: 2 }));
    const ev = { id: 999, kind: 'merchant', x: 0, y: 0, stock: merchantStock(s) };
    s.p.glimmer = ev.stock[0].price;
    const ok1 = buyItem(s, ev, 0), ok2 = buyItem(s, ev, 1);
    return ok1 && !ok2 && s.p.glimmer === 0 && ev.stock[0].sold ? { status: 'pass', detail: `${ev.stock[0].id} für ${ev.stock[0].price}` } : { status: 'fail', detail: `Kauf1 ${ok1}, Kauf2 ${ok2}, Glimmer ${s.p.glimmer}` };
  });

  // ---------------- progression ----------------
  add('Progression', 'Stufenkurve steigt monoton', () => {
    for (let l = 1; l < 120; l++) if (xpNeeded(l + 1) <= xpNeeded(l)) return { status: 'fail', detail: 'bei Stufe ' + l };
    return { status: 'pass', detail: `Stufe 2: ${xpNeeded(1)}, Stufe 50: ${xpNeeded(49)}` };
  });
  add('Progression', 'Feuerschale → Relikt-Wahl', () => {
    const s = ensureRuntime(createRun({ seed: 5 }));
    lightBrazier(s, s.br[0]);
    return s.pendingRelics === 1 && s.br[0].lit ? { status: 'pass', detail: '1/3 entzündet' } : { status: 'fail', detail: `offen ${s.pendingRelics}` };
  });
  add('Progression', 'Alle Schalen + Mitternacht → Wächter', () => {
    const s = ensureRuntime(createRun({ seed: 5 }));
    s.p.god = true;
    for (const b of s.br) lightBrazier(s, b);
    s.pendingRelics = 0; s.st = midnight(s);
    play(s, 5, false);
    return s.phase === 'boss' && s.boss ? { status: 'pass', detail: 'Wächter erscheint' } : { status: 'fail', detail: 'Phase ' + s.phase };
  });
  add('Progression', 'Wächter besiegt → Morgendämmerung, Truhe, Riss, Pfadwahl, nächstes Gebiet', () => {
    const s = ensureRuntime(createRun({ seed: 5 }));
    s.p.god = true;
    for (const b of s.br) lightBrazier(s, b);
    s.pendingRelics = 0; s.st = midnight(s);
    play(s, 5, false);
    const boss = s.en.find((e) => e.id === s.boss);
    if (!boss) return { status: 'fail', detail: 'kein Wächter' };
    killEnemy(s, boss);
    if (s.phase !== 'cleared' || !s.rift) return { status: 'fail', detail: 'keine Morgendämmerung' };
    const chest = s.pk.find((q) => q.kind === 'bigchest');
    s.p.x = chest.x; s.p.y = chest.y; step(s, { mx: 0, my: 0 }, DT);
    while (s.pause && s.pause.kind !== 'path') { resolve(s, 'pick', 0); step(s, { mx: 0, my: 0 }, DT); }
    s.p.x = s.rift.x; s.p.y = s.rift.y;
    for (let i = 0; i < 10 && !s.pause; i++) step(s, { mx: 0, my: 0 }, DT);
    if (s.pause?.kind !== 'path') return { status: 'fail', detail: 'Riss öffnet keine Pfadwahl' };
    resolve(s, 'pick', 0);
    return s.stage === 2 && s.phase === 'explore' ? { status: 'pass', detail: `Gebiet 2: ${s.biome}` } : { status: 'fail', detail: `Gebiet ${s.stage}` };
  });

  // ---------------- unlocks ----------------
  add('Freischaltungen', 'Reise-Ende: Sternstaub, Kodex, Laterne', () => {
    const p = defaultProfile();
    const s = play(createRun({ seed: 9 }), 60);
    s.stage = 2;
    const sum = applyRunToProfile(p, s, null);
    return sum.dust > 0 && p.unlocks.lanterns.includes('cinder') && p.stats.runs === 1 ? { status: 'pass', detail: `+${sum.dust} Sternstaub, Zunder frei` } : { status: 'fail', detail: JSON.stringify(sum).slice(0, 120) };
  });
  add('Freischaltungen', 'Konstellation: Kauf, Voraussetzung, Erstattung', () => {
    const p = defaultProfile(); p.dust = 500;
    const blocked = !buyTalent(p, 'k_crit');
    const a = buyTalent(p, 'k_might'), b = buyTalent(p, 'k_crit');
    const back = refundTalents(p);
    return blocked && a && b && p.dust === 500 ? { status: 'pass', detail: `${back} erstattet` } : { status: 'fail', detail: `blockiert ${blocked}, ${a}/${b}, Staub ${p.dust}` };
  });
  add('Freischaltungen', 'Erfolge auswertbar', () => {
    const p = defaultProfile(); p.stats.runs = 1; p.stats.kills = 600;
    const got = checkAchievements(p);
    return got.includes('first_light') && got.includes('kills_500') ? { status: 'pass', detail: got.join(', ') } : { status: 'fail', detail: got.join(', ') };
  });

  // ---------------- saves ----------------
  add('Speicherstände', 'Export/Import mit Prüfsumme', () => {
    const p = defaultProfile('Diag'); p.dust = 123;
    const t = exportProfile(p);
    const back = importProfile(t);
    let tamper = false;
    try { const x = JSON.parse(t); x.data = x.data.replace('123', '124'); importProfile(JSON.stringify(x)); } catch { tamper = true; }
    return back.dust === 123 && tamper ? { status: 'pass', detail: `${t.length} Bytes, Manipulation erkannt` } : { status: 'fail', detail: 'Roundtrip oder Prüfsumme defekt' };
  });
  add('Speicherstände', `Migration v0/v1 → v${PROFILE_VERSION}`, () => {
    for (const [k, sample] of Object.entries(LEGACY_SAMPLES)) {
      const p = migrateProfile(JSON.parse(JSON.stringify(sample)));
      const v = validateProfile(p);
      if (!v.ok) return { status: 'fail', detail: `${k}: ${v.errors.map((e) => e.path + ' ' + e.msg).join('; ')}` };
    }
    return { status: 'pass', detail: Object.keys(LEGACY_SAMPLES).join(', ') + ' gültig' };
  });
  add('Speicherstände', 'Speichern/Laden (isolierter Namensraum)', () => withNamespace(DIAG_NS, () => {
    const p = defaultProfile('Diag'); p.dust = 77; p.suspended = serializeRun(play(createRun({ seed: 4 }), 10));
    saveSlot(0, p);
    const back = loadSlot(0);
    const s = deserializeRun(back.suspended);
    const ok = back.dust === 77 && s.t >= 10 && checkRunInvariants(s).length === 0;
    for (const k of rawKeys(DIAG_NS + '.')) devWrite(k, null);
    return ok ? { status: 'pass', detail: 'Profil + laufende Reise' } : { status: 'fail', detail: 'Daten weichen ab' };
  }));
  add('Speicherstände', 'Beschädigter Slot wird gesichert statt verworfen', () => withNamespace(DIAG_NS, () => {
    devWrite(DIAG_NS + '.slot.2', '{"v":2,broken');
    const r = loadSlot(2);
    const backup = rawGet(DIAG_NS + '.slot.2.corrupt');
    for (const k of rawKeys(DIAG_NS + '.')) devWrite(k, null);
    return r === null && backup ? { status: 'pass', detail: 'Sicherungskopie .corrupt angelegt' } : { status: 'fail', detail: 'kein Backup' };
  }));
  add('Speicherstände', 'Aktives Profil gültig', () => {
    const p = o.game?.profile;
    if (!p) return { status: 'na', detail: 'kein laufendes Spiel' };
    const v = validateProfile(p);
    if (!v.ok) return { status: 'fail', detail: v.errors.map((e) => e.path + ': ' + e.msg).join('; ') };
    return v.warnings.length ? { status: 'warn', detail: v.warnings.map((e) => e.path + ': ' + e.msg).join('; ') } : { status: 'pass', detail: p.name };
  });

  // ---------------- events ----------------
  add('Ereignisse', 'Goldschatten, Schattenflut, Sternenfall', () => {
    const s = ensureRuntime(createRun({ seed: 6 }));
    triggerTimedEvent(s, 'golden'); triggerTimedEvent(s, 'surge'); triggerTimedEvent(s, 'starfall');
    const ok = s.en.some((e) => e.type === 'golden') && s.dir.surgeT > 0 && s.haz.filter((h) => h.kind === 'star').length === 6;
    return ok ? { status: 'pass', detail: 'alle drei wirksam' } : { status: 'fail', detail: 'mindestens ein Ereignis ohne Wirkung' };
  });
  add('Ereignisse', 'Blutschrein: Flamme gegen Relikt', () => {
    const s = ensureRuntime(createRun({ seed: 6 }));
    const hp = s.S.maxHp, ev = { id: 1, kind: 'shrine' };
    shrineChoose(s, ev, 'blood');
    return s.S.maxHp < hp && s.pendingRelics === 1 && ev.done ? { status: 'pass', detail: `${hp} → ${s.S.maxHp}` } : { status: 'fail', detail: 'keine Wirkung' };
  });
  add('Ereignisse', 'Gefangene Laterne befreien', () => {
    const s = ensureRuntime(createRun({ seed: 6, rescuable: ['rime'] }));
    s.stage = 1; setupStage(s, 'archive');
    const cage = s.ev.find((e) => e.kind === 'cage');
    if (!cage) return { status: 'fail', detail: 'kein Käfig im Archiv' };
    s.p.god = true; s.p.x = cage.x + 200; s.p.y = cage.y;
    step(s, { mx: 0, my: 0 }, DT);
    for (const e of s.en) if (e.cage === cage.id) killEnemy(s, e);
    s.p.x = cage.x; s.p.y = cage.y; s.pause = null;
    step(s, { mx: 0, my: 0 }, DT);
    return s.stats.rescued.includes('rime') ? { status: 'pass', detail: 'Raureif befreit' } : { status: 'fail', detail: `Wachen ${cage.guards}` };
  });
  add('Ereignisse', 'Drei Glocken → geheimes Relikt', () => {
    const s = ensureRuntime(createRun({ seed: 6 }));
    s.stage = 1; setupStage(s, 'archive');
    const bells = s.ev.filter((e) => e.kind === 'bell');
    for (const b of bells) { s.p.x = b.x; s.p.y = b.y; s.pause = null; step(s, { mx: 0, my: 0 }, DT); }
    return bells.length === 3 && s.p.relics.includes('bellkeeper') ? { status: 'pass', detail: 'Glöcknerspiel erhalten' } : { status: 'fail', detail: `${bells.length} Glocken` };
  });

  // ---------------- developer functions ----------------
  add('Entwicklerfunktionen', 'Alle Aktionen in isolierter Umgebung', () => withNamespace(DIAG_NS, () => {
    const fails = [], skipped = [];
    let passed = 0;
    for (const id of Object.keys(ACTIONS)) {
      const host = makeSandboxHost();
      const api = new DevAPI(host);
      if (ACTIONS[id].needs !== 'menu') host.startRun({ seed: 21 });
      if (id === 'boss.kill' || id === 'save.restore' || id === 'save.deleteSnapshot') {
        if (id === 'boss.kill') api.exec('boss.spawn', {});
        else api.exec('save.snapshot', { name: 'diag' });
      }
      if (id === 'relic.remove') api.exec('relic.add', { id: 'compass' });
      if (id === 'sigil.remove') api.exec('sigil.add', { id: 'wick' });
      if (id === 'quick.undo') api.exec('player.heal');
      if (id === 'save.duplicate') api.exec('save.preset', { preset: 'early', slot: 1, confirmed: true });
      if (id === 'save.import') { const r = api.exec('save.export'); var importText = r.data.text; }
      const args = { confirmed: true };
      if (id === 'save.import') args.text = importText;
      if (id === 'save.copyRegular') { skipped.push(id); continue; } // needs a regular save; covered by regression tests
      const r = api.exec(id, args);
      const inv = host.run ? checkRunInvariants(host.run) : [];
      if (!r.ok && /Interner Fehler/.test(r.msg)) fails.push(`${id}: ${r.msg}`);
      else if (inv.length) fails.push(`${id}: ${inv.join('; ')}`);
      else if (!r.ok) skipped.push(`${id} (${r.msg})`);
      else passed++;
    }
    for (const k of rawKeys(DIAG_NS + '.')) devWrite(k, null);
    if (fails.length) return { status: 'fail', detail: fails.join(' | ') };
    return { status: skipped.length > 1 ? 'warn' : 'pass', detail: `${passed}/${Object.keys(ACTIONS).length} ausgeführt${skipped.length ? '; Vorbedingung nicht erfüllt: ' + skipped.join(', ') : ''}` };
  }));
  add('Entwicklerfunktionen', 'Schreibschutz für reguläre Spielstände', () => {
    let refused = false;
    try { devWrite(REGULAR_NS + '.slot.0', 'x'); } catch { refused = true; }
    return refused ? { status: 'pass', detail: 'Schreibzugriff abgewiesen' } : { status: 'fail', detail: 'regulärer Slot beschreibbar!' };
  });

  // ---------------- UI ----------------
  add('Benutzeroberfläche', 'Grundgerüst & Schriften', browserOnly(() => {
    const ok = document.getElementById('game') && document.getElementById('ui');
    const fonts = document.fonts?.check?.('16px Cinzel') && document.fonts.check('16px Jost');
    if (!ok) return { status: 'fail', detail: 'Canvas oder UI-Wurzel fehlt' };
    return fonts ? { status: 'pass', detail: 'Canvas, UI, Cinzel, Jost' } : { status: 'warn', detail: 'Schriften noch nicht geladen' };
  }));
  add('Benutzeroberfläche', 'Alle Menüs rendern', browserOnly(async () => {
    if (!o.game) return { status: 'na', detail: 'kein Spiel' };
    const SCR = await import('../ui/screens.js');
    const names = ['titleScreen', 'selectScreen', 'constellationScreen', 'codexScreen', 'settingsScreen'];
    const bad = [];
    for (const n of names) { try { const node = SCR[n](o.game); node._cleanup?.(); if (!node.querySelector('button')) bad.push(n + ' ohne Bedienelemente'); } catch (e) { bad.push(`${n}: ${e.message}`); } }
    return bad.length ? { status: 'fail', detail: bad.join('; ') } : { status: 'pass', detail: names.length + ' Menüs' };
  }));
  add('Benutzeroberfläche', 'Bildwiederholrate', browserOnly(() => {
    const f = o.game?.fps;
    if (!f) return { status: 'na', detail: 'keine Messung' };
    return f >= 50 ? { status: 'pass', detail: `${f.toFixed(0)} FPS` } : f >= 30 ? { status: 'warn', detail: `${f.toFixed(0)} FPS` } : { status: 'fail', detail: `${f.toFixed(0)} FPS` };
  }));

  // ---------------- audio ----------------
  add('Audio', 'Audio-Engine', browserOnly(() => {
    const a = o.game?.audio;
    if (!(window.AudioContext || window.webkitAudioContext)) return { status: 'fail', detail: 'WebAudio nicht verfügbar' };
    if (!a?.ctx) return { status: 'warn', detail: 'noch nicht entsperrt (erst nach Berührung/Taste)' };
    const st = a.ctx.state;
    const vol = Math.abs(a.vol.master - o.game.settings.master) < 1e-6;
    if (!vol) return { status: 'fail', detail: 'Lautstärke nicht synchron mit Einstellungen' };
    return st === 'running' ? { status: 'pass', detail: `läuft, ${a.ctx.sampleRate} Hz, Stimmung ${a.mood}` } : { status: 'warn', detail: 'Kontext ' + st };
  }));

  // ---------------- offline ----------------
  add('Offline', 'Service Worker', browserOnly(async () => {
    if (!('serviceWorker' in navigator)) return { status: 'fail', detail: 'nicht unterstützt' };
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg) return { status: new URLSearchParams(location.search).has('nosw') ? 'warn' : 'fail', detail: 'nicht registriert' + (location.search.includes('nosw') ? ' (?nosw aktiv)' : '') };
    return navigator.serviceWorker.controller ? { status: 'pass', detail: 'aktiv und steuert die Seite' } : { status: 'warn', detail: 'registriert, steuert die Seite erst nach Neuladen' };
  }));
  add('Offline', 'Offline-Cache vollständig', browserOnly(async () => {
    if (!('caches' in window)) return { status: 'fail', detail: 'Cache API fehlt' };
    let list;
    try { const txt = await (await fetch('./sw.js', { cache: 'no-store' })).text(); list = JSON.parse(txt.match(/const PRECACHE = (\[[\s\S]*?\]);/)[1]); }
    catch {
      // offline: the full list lives in sw.js, which is not reachable – check the files the game cannot start without
      const name = (await caches.keys()).find((k) => k.startsWith('emberwake-'));
      if (!name) return { status: 'na', detail: 'offline und kein Cache – nicht prüfbar' };
      const c = await caches.open(name), core = ['./index.html', './styles.css', './src/main.js', './src/game.js', './src/ui/devcenter.js'];
      const miss = [];
      for (const u of core) if (!(await c.match(new URL(u, location.href).href, { ignoreSearch: true }))) miss.push(u);
      return miss.length ? { status: 'fail', detail: 'offline, Kerndateien fehlen: ' + miss.join(', ') } : { status: 'pass', detail: `offline: ${core.length} Kerndateien in ${name} (vollständige Liste nur online prüfbar)` };
    }
    const keys = await caches.keys();
    const name = keys.find((k) => k.startsWith('emberwake-'));
    if (!name) return new URLSearchParams(location.search).has('nosw') ? { status: 'na', detail: 'Service Worker per ?nosw deaktiviert – Offline-Cache nicht prüfbar' } : { status: 'fail', detail: 'kein Emberwake-Cache' };
    const c = await caches.open(name);
    const missing = [];
    for (const u of list) if (!(await c.match(u, { ignoreSearch: true }))) missing.push(u);
    return missing.length ? { status: 'fail', detail: `${missing.length} fehlen: ${missing.slice(0, 5).join(', ')}` } : { status: 'pass', detail: `${list.length} Dateien in ${name}` };
  }));

  // ---------------- run ----------------
  const t0all = Date.now();
  for (let i = 0; i < checks.length; i++) {
    const c = checks[i];
    const t0 = (typeof performance !== 'undefined' ? performance : Date).now();
    let r;
    try { r = await c.fn(); } catch (e) { r = { status: 'fail', detail: 'Ausnahme: ' + e.message }; }
    const res = { group: c.group, name: c.name, status: r.status, detail: r.detail || '', ms: Math.round((typeof performance !== 'undefined' ? performance : Date).now() - t0) };
    results.push(res);
    o.onProgress?.(i + 1, checks.length, res);
    await new Promise((r2) => setTimeout(r2, 0));
  }
  // isolation proof
  const fp1 = regularFingerprint();
  const leftovers = rawKeys(DIAG_NS + '.');
  results.push({ group: 'Isolation', name: 'Reguläre Spielstände unverändert', status: fp0 === fp1 ? 'pass' : 'fail', detail: fp0 === fp1 ? 'Fingerabdruck identisch' : 'Fingerabdruck geändert!', ms: 0 });
  results.push({ group: 'Isolation', name: 'Testumgebung aufgeräumt', status: leftovers.length ? 'fail' : 'pass', detail: leftovers.length ? leftovers.join(', ') : 'keine Rückstände', ms: 0 });
  const summary = { pass: 0, warn: 0, fail: 0, na: 0 };
  for (const r of results) summary[r.status]++;
  return { app: 'Emberwake', version: GAME_VERSION, date: new Date().toISOString(), env, ns: getNamespace(), durationMs: Date.now() - t0all, userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : 'node', summary, results };
}

export function reportToMarkdown(rep) {
  const icon = { pass: '✅', warn: '⚠️', fail: '❌', na: '➖' };
  let md = `# Emberwake – Systemprüfung\n\n- Version: ${rep.version}\n- Datum: ${rep.date}\n- Umgebung: ${rep.env} (${rep.userAgent})\n- Dauer: ${rep.durationMs} ms\n- Ergebnis: ${rep.summary.pass} bestanden, ${rep.summary.warn} Warnungen, ${rep.summary.fail} fehlgeschlagen, ${rep.summary.na} nicht überprüfbar\n\n| Bereich | Prüfung | Status | Details | ms |\n|---|---|---|---|---|\n`;
  for (const r of rep.results) md += `| ${r.group} | ${r.name} | ${icon[r.status]} ${STATUS[r.status]} | ${String(r.detail).replace(/\|/g, '/')} | ${r.ms} |\n`;
  return md;
}
