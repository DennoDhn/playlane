// Live data sources for the Developer Control Center: performance metrics, state watch, inspector views.
// Every value comes from a real measurement or the real state; unavailable metrics are reported as such.
import { midnight } from '../sim/director.js';
import { BOSSES } from '../data/bosses.js';
import { gloomMods } from '../sim/stats.js';

export const NA = 'nicht verfügbar';

export class PerfMonitor {
  constructor() {
    this.frames = []; // { dt, sim, render, ui, steps }
    this.max = 240;
    this.sw = { state: '…', caches: [] };
    this.lastAsync = 0;
  }
  push(f) { this.frames.push(f); if (this.frames.length > this.max) this.frames.shift(); }
  stats() {
    const F = this.frames;
    if (!F.length) return null;
    const avg = (k) => F.reduce((a, f) => a + f[k], 0) / F.length;
    const dts = F.map((f) => f.dt * 1000).sort((a, b) => a - b);
    return {
      fps: 1 / avg('dt'),
      frameAvg: avg('dt') * 1000, frameP95: dts[Math.floor(dts.length * 0.95)] || 0, frameMax: dts[dts.length - 1] || 0,
      sim: avg('sim'), render: avg('render'), ui: avg('ui'), steps: avg('steps'),
    };
  }
  /** Loading times from the Navigation Timing API plus the game's own boot measurement. */
  static loadTimes() {
    const out = {};
    try {
      const n = performance.getEntriesByType('navigation')[0];
      if (n) { out.ttfb = n.responseStart; out.dcl = n.domContentLoadedEventEnd; out.load = n.loadEventEnd || null; out.transfer = n.transferSize; out.fromCache = n.transferSize === 0; }
    } catch { /* not supported */ }
    out.boot = window.__bootMs ?? null;
    return out;
  }
  static memory() {
    const m = performance.memory;
    if (!m) return null;
    return { used: m.usedJSHeapSize, total: m.totalJSHeapSize, limit: m.jsHeapSizeLimit };
  }
  /** Service worker + cache status (async, polled at most every 3 s). */
  async refreshAsync(force) {
    if (!force && performance.now() - this.lastAsync < 3000) return this.sw;
    this.lastAsync = performance.now();
    const sw = { supported: 'serviceWorker' in navigator, state: NA, controller: false, caches: [], storage: null };
    try {
      if (sw.supported) {
        const reg = await navigator.serviceWorker.getRegistration();
        sw.state = reg ? (reg.active?.state || reg.installing?.state || reg.waiting?.state || 'registriert') : 'nicht registriert';
        sw.waiting = !!reg?.waiting;
        sw.controller = !!navigator.serviceWorker.controller;
      }
      if ('caches' in window) {
        for (const k of await caches.keys()) { const c = await caches.open(k); sw.caches.push({ name: k, entries: (await c.keys()).length }); }
      }
      if (navigator.storage?.estimate) { const e = await navigator.storage.estimate(); sw.storage = { usage: e.usage, quota: e.quota }; }
    } catch (e) { sw.error = e.message; }
    this.sw = sw;
    return sw;
  }
}

/** Watches a few key values each tick and reports changes (for the "Zustandsänderungen" log). */
export function watchKeys(s, profile) {
  const o = { profileDust: profile?.dust, lanterns: profile?.unlocks.lanterns.length };
  if (!s) return o;
  return Object.assign(o, {
    phase: s.phase, stage: s.stage, biome: s.biome, level: s.p.level, modal: s.pause?.kind || '–',
    boss: s.boss ? s.en.find((e) => e.id === s.boss)?.bossId : '–', braziers: s.br.filter((b) => b.lit).length,
    build: s.p.glyphs.map((g) => g.id + g.lv + (g.evo ? '*' : '')).join(',') + '|' + s.p.sigils.map((g) => g.id + g.lv).join(','),
    relics: s.p.relics.length, gloom: s.gloom, tune: JSON.stringify(s.tune || {}), god: !!s.p.god,
  });
}
export function diffKeys(a, b) {
  const out = [];
  if (!a) return out;
  if (('phase' in a) !== ('phase' in b)) return ['phase' in b ? `Reise aktiv: Gebiet ${b.stage} (${b.biome})` : 'Reise beendet'];
  for (const k in b) if (a[k] !== b[k]) out.push(`${k}: ${a[k] ?? '–'} → ${b[k] ?? '–'}`);
  return out;
}

/** Structured inspector sections built from the real run state. */
export function inspectorSections(s, profile, game) {
  const sec = [];
  const row = (k, v, cls = '') => ({ k, v, cls });
  if (profile) sec.push({ id: 'profile', title: 'Profil', rows: [row('Name', profile.name), row('Sternstaub', profile.dust), row('Laternen', profile.unlocks.lanterns.length + ' frei'), row('Düsternis frei bis', profile.unlocks.gloom), row('Reisen / Siege', `${profile.stats.runs} / ${profile.stats.wins}`), row('Testspielstand', profile.testSave ? 'ja' : 'nein', profile.testSave ? 'warn' : ''), row('Laufende Reise gespeichert', profile.suspended ? 'ja' : 'nein')] });
  if (!s) { sec.push({ id: 'run', title: 'Reise', rows: [row('Status', 'keine aktive Reise (' + (game?.mode || '–') + ')')] }); return sec; }
  const p = s.p, S = s.S, D = s.dir, mid = midnight(s);
  const boss = s.boss ? s.en.find((e) => e.id === s.boss) : null;
  sec.push({ id: 'res', title: 'Ressourcen', rows: [
    row('Flamme', `${p.hp.toFixed(1)} / ${S.maxHp}`, p.hp / S.maxHp < 0.3 ? 'bad' : ''), row('Stufe', p.level), row('Erfahrung', `${p.xp.toFixed(1)} / ${p.xpNext}`),
    row('Glimmer', p.glimmer), row('Neuwürfe / Verbannungen', `${s.rerolls} / ${s.banishes}`), row('Wiederbelebungen', s.revives + (s.phoenixUsed ? ' (Phönix verbraucht)' : '')),
    row('Sprint-Ladungen', `${p.dashCharges} / ${S.dashCharges}`), row('Licht', `${p.light?.toFixed(0)} (Basis ${S.lightR.toFixed(0)}, erstickt ${(p.snuff * 100).toFixed(0)} %)`),
  ] });
  sec.push({ id: 'sys', title: 'Aktive Systeme', rows: [
    row('Modus', s.mode), row('Phase', s.phase, s.phase === 'dead' ? 'bad' : ''), row('Gebiet', `${s.stage}: ${s.biome}${s.pathMod ? ' · ' + s.pathMod : ''}`),
    row('Zeit (gesamt / Gebiet)', `${s.t.toFixed(1)} s / ${s.st.toFixed(1)} s`), row('Auswahlfenster', s.pause ? s.pause.kind : '–'),
    row('Offene Wahlen', `Stufen ${s.pendingLevels}, Relikte ${s.pendingRelics}`), row('Wächter', boss ? `${boss.bossId} ${boss.hp.toFixed(0)}/${boss.maxHp.toFixed(0)} Phase ${boss.ph}` : '–'),
    row('Direktor', `Spawn-Akku ${D.acc.toFixed(2)}, Welle in ${D.waveT.toFixed(0)} s, Elite in ${D.eliteT.toFixed(0)} s`),
    row('Flut / Entzünden / Wächter-Timer', `${(D.surgeT || 0).toFixed(1)} / ${(D.kindling || 0).toFixed(2)} / ${(D.bossT || 0).toFixed(1)}`),
    row('Düsternis', `${s.gloom} (Leben ×${gloomMods(s.gloom).hp.toFixed(2)})`), row('Live-Parameter', s.tune ? JSON.stringify(s.tune) : 'Standard'),
    row('Gottmodus', p.god ? 'an' : 'aus', p.god ? 'warn' : ''), row('Zufallszustand', s.rng), row('Entwickler-verändert', s.devTouched ? 'ja' : 'nein', s.devTouched ? 'warn' : ''),
  ] });
  sec.push({ id: 'cond', title: 'Fortschrittsbedingungen', rows: [
    row('Feuerschalen', `${s.br.filter((b) => b.lit).length} / ${s.br.length}` + s.br.map((b) => b.lit ? ' ●' : ` ○${Math.round(b.prog * 100)}%`).join(''), s.br.every((b) => b.lit) ? 'good' : ''),
    row('Mitternacht', s.st >= mid ? `erreicht (${mid} s)` : `in ${(mid - s.st).toFixed(0)} s`, s.st >= mid ? 'good' : ''),
    row('Wächter erzwungen ab', `${330} s Gebietszeit${D.forced ? ' (ausgelöst)' : ''}`),
    row('Riss', s.rift ? (s.rift.open ? 'offen' : 'wartet auf Truhe') : '–', s.rift?.open ? 'good' : ''),
    row('Besiegte Wächter', s.bossesKilled.join(', ') || '–'),
  ] });
  sec.push({ id: 'events', title: 'Laufende Ereignisse', rows: [
    ...s.sched.map((e) => row('Zeitplan: ' + e.kind, e.done ? 'ausgelöst' : `bei ${e.t.toFixed(0)} s (in ${(e.t - s.st).toFixed(0)} s)`, e.done ? '' : 'good')),
    ...s.ev.map((e) => row('Karte: ' + e.kind, `${e.done ? 'erledigt' : 'offen'} · ${Math.hypot(e.x - p.x, e.y - p.y).toFixed(0)} entfernt${e.kind === 'cage' ? ` · Wachen ${e.guards}` : ''}`)),
    row('Gefahren', s.haz.length), row('Wellen', s.waves.length),
  ] });
  const byType = {};
  for (const e of s.en) byType[e.type + (e.elite ? '★' : '')] = (byType[e.type + (e.elite ? '★' : '')] || 0) + 1;
  const pk = {};
  for (const q of s.pk) pk[q.kind] = (pk[q.kind] || 0) + 1;
  sec.push({ id: 'obj', title: 'Aktive Spielobjekte', rows: [
    row('Gegner', `${s.en.length}: ` + Object.entries(byType).map(([k, v]) => `${k} ${v}`).join(', ')),
    row('Geschosse (eigene / feindliche)', `${s.pr.length} / ${s.ep.length}`), row('Aufsammelbares', Object.entries(pk).map(([k, v]) => `${k} ${v}`).join(', ') || '0'),
    row('Zonen / Strahlen / Diener', `${s.zones.length} / ${s.beams.length} / ${s.minions.length}`), row('Hindernisse', s.ob.length),
  ] });
  const res = Object.entries(S.res || {}).filter(([, v]) => v).map(([k]) => k).join(', ') || '–';
  sec.push({ id: 'calc', title: 'Berechnungen (computeStats)', rows: [
    ...Object.entries(S).filter(([k]) => k !== 'res').map(([k, v]) => row(k, typeof v === 'number' ? +v.toFixed(3) : String(v))),
    row('Resonanzen', res), row('Reise-Modifikatoren', JSON.stringify(s.runMods)),
  ] });
  return sec;
}

/** Flattens an object into "path = value" lines for searching the raw state. Large arrays are summarized. */
export function flatten(obj, prefix = '', out = [], depth = 0) {
  if (out.length > 4000 || depth > 6) return out;
  if (obj === null || typeof obj !== 'object') { out.push([prefix, obj]); return out; }
  if (Array.isArray(obj) && obj.length > 30) { out.push([prefix, `[Array ${obj.length}]`]); obj = obj.slice(0, 30); }
  for (const k of Object.keys(obj)) {
    if (k.startsWith('_')) continue;
    flatten(obj[k], prefix ? `${prefix}.${k}` : k, out, depth + 1);
  }
  return out;
}
export { BOSSES };
