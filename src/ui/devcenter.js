// Developer Control Center – the dashboard for the DevAPI. Every control executes a registered action.
import { el, esc } from './dom.js';
import { ACTIONS, CATEGORIES } from '../dev/api.js';
import { PerfMonitor, inspectorSections, flatten, watchKeys, diffKeys, NA } from '../dev/monitor.js';
import { runSystemCheck, reportToMarkdown, STATUS } from '../dev/diagnostics.js';
import { SLOTS, loadSlot, readRegularSlot, rawGet, devWrite, getNamespace } from '../save/storage.js';
import { PRESETS } from '../dev/presets.js';
import { GLYPHS, SIGILS, GLYPH_MAX_LV } from '../data/glyphs.js';
import { RELICS } from '../data/relics.js';
import { TALENTS } from '../data/talents.js';
import { LANTERN_ORDER, LANTERNS } from '../data/lanterns.js';
import { ENEMIES } from '../data/enemies.js';
import { BOSSES } from '../data/bosses.js';
import { BIOMES } from '../data/biomes.js';
import { ACHIEVEMENTS } from '../data/achievements.js';
import { validateProfile } from '../save/validate.js';
import { exportProfile } from '../save/profile.js';

const ICON = {
  quick: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
  state: '<path d="M4 6h16M4 12h16M4 18h10"/><circle cx="17" cy="18" r="2"/>',
  content: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  sim: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/>',
  inspect: '<circle cx="11" cy="11" r="6"/><path d="m20 20-4.5-4.5"/>',
  perf: '<path d="M3 17l5-6 4 4 8-9"/><path d="M3 21h18"/>',
  saves: '<path d="M5 3h11l3 3v15H5z"/><path d="M8 3v5h7V3M8 14h8v7H8z"/>',
  check: '<path d="M4 12l5 5L20 6"/>',
  star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  play: '<path d="M7 4v16l13-8z"/>', pause: '<path d="M7 4h4v16H7zM13 4h4v16h-4z"/>', step: '<path d="M6 4v16l10-8z"/><path d="M18 4v16"/>',
};
const svg = (k, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICON[k]}</svg>`;
const TABS = [['quick', 'Schnell'], ['state', 'Zustand'], ['content', 'Inhalte'], ['sim', 'Simulation'], ['inspect', 'Inspektor'], ['perf', 'Leistung'], ['saves', 'Spielstände'], ['check', 'Prüfung']];
const fmtB = (b) => b == null ? NA : b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : (b / 1024).toFixed(0) + ' KB';
const fmtMs = (v) => v == null || !Number.isFinite(v) ? NA : v.toFixed(v < 10 ? 2 : 0) + ' ms';
const tname = (x) => x?.de || x;
/** Human-readable label for content ids in selects (value stays the id). */
function optLabel(param, x, api) {
  const id = String(x);
  if (param.label === 'Snapshot') { const s = api.listSnapshots().find((y) => y.id === id); return s ? s.name : id; }
  if (param.label === 'Erfolg') { const a = ACHIEVEMENTS.find((y) => y.id === id); return a ? tname(a.name) : id; }
  const src = { Glyphe: GLYPHS, Siegel: SIGILS, Relikt: RELICS, Laterne: LANTERNS, Stern: TALENTS, 'Wächter': BOSSES, Typ: ENEMIES, Gebiet: BIOMES }[param.label];
  const nm = src?.[id]?.name;
  return nm ? `${tname(nm)} · ${id}` : id;
}

export class DevCenter {
  constructor(game, root, api) {
    this.game = game; this.root = root; this.api = api;
    this.tab = 'quick'; this.open = false; this.search = '';
    this.perf = new PerfMonitor();
    this.logFilter = { kinds: new Set(['action', 'error', 'warn', 'event', 'state']), q: '' };
    this.rawQ = ''; this.catKind = 'alle'; this.catQ = '';
    this.report = null; this.lastWatch = null; this.prev = {};
    this.favs = this.loadFavs();
    this.btn = el(`<button class="devbtn" aria-label="Developer Control Center">${svg('quick')} DEV</button>`);
    this.badge = el('<div class="devbadge">ENTWICKLERMODUS · TESTSPIELSTÄNDE</div>');
    this.btn.addEventListener('click', () => this.toggle());
    root.appendChild(this.btn); root.appendChild(this.badge);
    window.addEventListener('keydown', (e) => {
      if (e.key === 'F2' || (e.key === '`' && !/INPUT|TEXTAREA/.test(e.target.tagName))) { e.preventDefault(); this.toggle(); }
    });
    api.on((ev) => this.onApi(ev));
    this.toastBox = el('<div class="dc-toasts"></div>');
    root.appendChild(this.toastBox);
    setInterval(() => this.watch(), 1000);
  }

  // ---------------- persistence of favourites ----------------
  loadFavs() { try { return new Set(JSON.parse(rawGet(getNamespace() + '.favs') || '[]')); } catch { return new Set(); } }
  saveFavs() { try { devWrite(getNamespace() + '.favs', JSON.stringify([...this.favs])); } catch { /* not in dev ns */ } }

  toggle(force) {
    this.open = force ?? !this.open;
    if (this.open) this.build(); else { this.panel?.remove(); this.panel = null; }
    this.btn.classList.toggle('on', this.open);
  }

  // ---------------- API events ----------------
  onApi(ev) {
    if (ev.type === 'change' || ev.type === 'fail') {
      const r = ev.result;
      this.toast(r.ok ? (r.warn || r.warnings?.length ? 'warn' : 'ok') : 'err', r.msg + (r.warnings?.length ? ' · Konsistenz: ' + r.warnings.join('; ') : ''));
      if (this.open) this.refresh(true);
    }
    if (ev.type === 'log' && this.open && this.tab === 'inspect') this.renderLog();
  }
  toast(kind, msg) {
    const t = el(`<div class="dc-toast ${kind}"><b>${kind === 'ok' ? 'OK' : kind === 'warn' ? 'Hinweis' : 'Fehler'}</b><span>${esc(msg)}</span></div>`);
    this.toastBox.appendChild(t);
    setTimeout(() => t.classList.add('out'), 3200);
    setTimeout(() => t.remove(), 3600);
  }

  /** Every 1 s: record state changes into the log (works also when the panel is closed). */
  watch() {
    const s = this.game.devHost.getRun();
    const w = watchKeys(s, this.game.profile);
    const d = diffKeys(this.lastWatch, w);
    if (d.length && this.lastWatch) this.api.record('state', d.join(' · '));
    this.lastWatch = w;
  }

  // ---------------- execution with confirmation ----------------
  async run(id, args = {}) {
    let r = this.api.exec(id, args);
    if (r.needsConfirm) {
      if (!(await this.confirm(r.msg))) return null;
      r = this.api.exec(id, { ...args, confirmed: true });
    }
    return r;
  }
  confirm(msg) {
    return new Promise((res) => {
      const d = el(`<div class="dc-confirm"><div class="box"><div class="t">Bestätigen</div><p>${esc(msg)}</p><div class="row"><button class="dc-b ghost no">Abbrechen</button><button class="dc-b danger yes">Ausführen</button></div></div></div>`);
      const done = (v) => { d.remove(); res(v); };
      d.querySelector('.no').onclick = () => done(false);
      d.querySelector('.yes').onclick = () => done(true);
      (this.panel || this.root).appendChild(d);
      d.querySelector('.yes').focus();
    });
  }

  // ---------------- layout ----------------
  build() {
    this.panel?.remove();
    const p = el(`<div class="dc" role="dialog" aria-label="Developer Control Center">
      <header class="dc-head">
        <div class="dc-brand"><span class="dot"></span><b>CONTROL CENTER</b><small>v2 · ${esc(getNamespace())}</small></div>
        <label class="dc-search">${svg('inspect')}<input type="search" placeholder="Aktion suchen …" aria-label="Aktion suchen" value="${esc(this.search)}"></label>
        <div class="dc-chips"></div>
        <button class="dc-icon undo" title="Rückgängig (letzte Aktion)">${svg('undo')}<i class="n"></i></button>
        <button class="dc-icon close" title="Schließen (F2)">${svg('close')}</button>
      </header>
      <nav class="dc-tabs">${TABS.map(([id, nm]) => `<button data-t="${id}" class="${id === this.tab ? 'on' : ''}">${svg(id)}<span>${nm}</span></button>`).join('')}</nav>
      <main class="dc-main"></main>
    </div>`);
    this.panel = p;
    this.root.appendChild(p);
    p.querySelector('.close').onclick = () => this.toggle(false);
    p.querySelector('.undo').onclick = () => this.run('quick.undo');
    const inp = p.querySelector('.dc-search input');
    inp.addEventListener('input', () => { this.search = inp.value; this.renderMain(); });
    inp.addEventListener('keydown', (e) => { if (e.key === 'Escape') { inp.value = ''; this.search = ''; this.renderMain(); } });
    p.querySelectorAll('.dc-tabs button').forEach((b) => b.onclick = () => { this.tab = b.dataset.t; this.search = ''; inp.value = ''; p.querySelectorAll('.dc-tabs button').forEach((x) => x.classList.toggle('on', x === b)); b.scrollIntoView?.({ inline: 'nearest', block: 'nearest' }); this.renderMain(); });
    this.renderMain();
    p.querySelector('.dc-tabs .on')?.scrollIntoView?.({ inline: 'nearest', block: 'nearest' });
    this.tick();
  }
  refresh(structural) {
    if (!this.panel) return;
    const a = document.activeElement;
    const typing = a && this.panel.contains(a) && /INPUT|TEXTAREA|SELECT/.test(a.tagName) && a.type !== 'range';
    if (structural && !typing) this.renderMain();
    this.renderChips();
  }
  /** Live update loop (only while open). */
  tick() {
    if (!this.panel) return;
    this.renderChips();
    this.liveValues();
    if (this.tab === 'inspect') this.renderInspector(false);
    if (this.tab === 'perf') this.renderPerf();
    setTimeout(() => requestAnimationFrame(() => this.tick()), 250);
  }
  renderChips() {
    const g = this.game, s = g.devHost.getRun(), c = this.panel?.querySelector('.dc-chips');
    if (!c) return;
    const st = this.perf.stats();
    c.innerHTML = `<span class="chip ${st && st.fps < 45 ? 'bad' : ''}">${st ? st.fps.toFixed(0) : '–'} FPS</span><span class="chip">${esc(g.mode)}${s ? ' · ' + esc(s.phase) : ''}</span>${this.api.sim.paused ? '<span class="chip warn">PAUSE</span>' : ''}${this.api.sim.timeScale !== 1 ? `<span class="chip warn">×${this.api.sim.timeScale}</span>` : ''}${g.profile.testSave ? '<span class="chip warn">TEST</span>' : ''}`;
    const n = this.panel.querySelector('.undo .n');
    n.textContent = this.api.undoStack.length || '';
    this.panel.querySelector('.undo').disabled = !this.api.undoStack.length;
  }

  renderMain() {
    const m = this.panel?.querySelector('.dc-main');
    if (!m) return;
    m.innerHTML = '';
    m.scrollTop = 0;
    if (this.search.trim()) return this.renderSearch(m);
    this['tab_' + this.tab](m);
  }

  // ---------------- generic action card ----------------
  card(id, opts = {}) {
    const a = ACTIONS[id];
    const av = this.api.available(id);
    const fav = this.favs.has(id);
    const params = (a.params || []).filter((p) => !(opts.hide || []).includes(p.name));
    const c = el(`<div class="dc-card ${av.ok ? '' : 'off'} ${a.confirm ? 'destr' : ''}" data-id="${id}">
      <div class="top"><div class="lbl">${esc(a.label)}</div><button class="fav ${fav ? 'on' : ''}" title="Favorit">${svg('star')}</button></div>
      ${opts.compact ? '' : `<div class="desc">${esc(a.desc || '')}</div>`}
      <div class="form">${params.map((p) => this.field(p, opts.preset?.[p.name])).join('')}
        <button class="dc-b go ${a.confirm ? 'danger' : ''}" ${av.ok ? '' : 'disabled'}>${av.ok ? (opts.go || 'Ausführen') : esc(av.why)}</button></div>
    </div>`);
    c.querySelector('.fav').onclick = () => { if (this.favs.has(id)) this.favs.delete(id); else this.favs.add(id); this.saveFavs(); c.querySelector('.fav').classList.toggle('on'); };
    c.querySelector('.go').onclick = async () => {
      const args = { ...(opts.preset || {}) };
      c.querySelectorAll('[data-p]').forEach((f) => { args[f.dataset.p] = f.type === 'checkbox' ? f.checked : f.value; });
      const r = await this.run(id, args);
      if (r) { c.classList.remove('flash-ok', 'flash-err'); void c.offsetWidth; c.classList.add(r.ok ? 'flash-ok' : 'flash-err'); if (opts.onResult) opts.onResult(r); }
    };
    return c;
  }
  field(p, preset) {
    const v = preset ?? p.default;
    let inner;
    if (p.type === 'enum') {
      let o = [];
      try { o = this.api.options(p); } catch { o = []; }
      inner = `<select data-p="${p.name}">${o.map((x) => `<option value="${esc(x)}" ${String(x) === String(v) ? 'selected' : ''}>${esc(optLabel(p, x, this.api))}</option>`).join('')}</select>`;
    } else if (p.type === 'bool') inner = `<input type="checkbox" data-p="${p.name}" ${v ? 'checked' : ''}>`;
    else if (p.type === 'str') inner = p.name === 'text' ? `<textarea data-p="${p.name}" rows="3" placeholder="Export-Text einfügen"></textarea>` : `<input type="text" data-p="${p.name}" value="${esc(v ?? '')}">`;
    else inner = `<input type="number" inputmode="decimal" data-p="${p.name}" value="${v ?? ''}" ${p.min !== undefined ? `min="${p.min}"` : ''} ${p.max !== undefined ? `max="${p.max}"` : ''} step="${p.type === 'int' ? 1 : 'any'}">`;
    return `<label class="f ${p.type}"><span>${esc(p.label)}</span>${inner}</label>`;
  }
  grid(ids, opts) { const g = el('<div class="dc-grid"></div>'); for (const id of ids) g.appendChild(this.card(id, opts)); return g; }
  section(title, extra = '') { return el(`<h3 class="dc-h">${esc(title)}${extra}</h3>`); }

  renderSearch(m) {
    const q = this.search.toLowerCase();
    const hits = Object.keys(ACTIONS).filter((id) => { const a = ACTIONS[id]; return (id + ' ' + a.label + ' ' + (a.desc || '') + ' ' + CATEGORIES[a.cat]).toLowerCase().includes(q); });
    m.appendChild(this.section(`Suche: ${hits.length} Aktionen`));
    if (!hits.length) m.appendChild(el('<p class="dc-empty">Keine Aktion gefunden.</p>'));
    m.appendChild(this.grid(hits));
  }

  // ---------------- tabs ----------------
  tab_quick(m) {
    const tiles = el('<div class="dc-tiles"></div>');
    for (const id of Object.keys(ACTIONS).filter((k) => ACTIONS[k].quick)) {
      const a = ACTIONS[id], av = this.api.available(id);
      const t = el(`<button class="dc-tile ${a.confirm ? 'destr' : ''}" ${av.ok ? '' : 'disabled'} title="${esc(a.desc)}"><b>${esc(a.label)}</b><small>${esc(av.ok ? a.desc : av.why)}</small></button>`);
      t.onclick = async () => {
        if (a.params?.length) { m.querySelector('.dc-quickform')?.remove(); const f = el('<div class="dc-quickform"></div>'); f.appendChild(this.card(id)); tiles.after(f); return; }
        const r = await this.run(id);
        if (r) { t.classList.remove('flash-ok', 'flash-err'); void t.offsetWidth; t.classList.add(r.ok ? 'flash-ok' : 'flash-err'); }
      };
      tiles.appendChild(t);
    }
    m.appendChild(this.section('Schnellaktionen'));
    m.appendChild(tiles);
    m.appendChild(this.section('Favoriten', ' <small>Stern an jeder Aktion setzen</small>'));
    if (this.favs.size) m.appendChild(this.grid([...this.favs].filter((id) => ACTIONS[id]), { compact: true }));
    else m.appendChild(el('<p class="dc-empty">Noch keine Favoriten.</p>'));
    m.appendChild(this.section('Letzte Ereignisse'));
    const log = el('<div class="dc-log short"></div>');
    log.innerHTML = this.api.log.slice(-10).reverse().map((e) => this.logLine(e)).join('') || '<p class="dc-empty">Noch nichts protokolliert.</p>';
    m.appendChild(log);
  }

  tab_state(m) {
    const s = this.game.devHost.getRun();
    if (s) {
      m.appendChild(this.section('Reise – Werte', ' <small>antippen zum Bearbeiten</small>'));
      const vals = [['hp', 'Flamme'], ['glimmer', 'Glimmer'], ['level', 'Stufe'], ['xp', 'Erfahrung +'], ['rerolls', 'Neuwürfe'], ['banishes', 'Verbannungen'], ['revives', 'Wiederbel.'], ['dashCharges', 'Sprints'], ['gloom', 'Düsternis'], ['stageTime', 'Gebietszeit']];
      const g = el('<div class="dc-values"></div>');
      for (const [f, nm] of vals) {
        const b = el(`<button class="dc-val" data-f="${f}"><span>${nm}</span><b data-live="${f}">–</b></button>`);
        b.onclick = () => this.editValue(b, f, nm);
        g.appendChild(b);
      }
      m.appendChild(g);
      m.appendChild(this.grid(['player.heal', 'player.god', 'level.up'], { compact: true }));
      // build editor
      m.appendChild(this.section('Build – Glyphen & Siegel'));
      const be = el('<div class="dc-build"></div>');
      for (const gl of s.p.glyphs) {
        const r = el(`<div class="dc-item"><b>${esc(tname(GLYPHS[gl.id].name))}</b><span class="tag">${gl.evo ? 'ENTWICKELT' : 'Stufe ' + gl.lv}</span>
          <button class="dc-b sm" data-a="-">−</button><button class="dc-b sm" data-a="+">+</button><button class="dc-b sm ${gl.evo ? 'on' : ''}" data-a="evo">Evo</button><button class="dc-b sm danger" data-a="x">Entfernen</button></div>`);
        r.querySelector('[data-a="-"]').onclick = () => this.run('glyph.set', { id: gl.id, lv: Math.max(1, gl.lv - 1), evo: gl.evo });
        r.querySelector('[data-a="+"]').onclick = () => this.run('glyph.set', { id: gl.id, lv: Math.min(GLYPH_MAX_LV, gl.lv + 1), evo: gl.evo });
        r.querySelector('[data-a=evo]').onclick = () => this.run('glyph.set', { id: gl.id, lv: GLYPH_MAX_LV, evo: !gl.evo });
        r.querySelector('[data-a=x]').onclick = () => this.run('glyph.remove', { id: gl.id });
        be.appendChild(r);
      }
      for (const sg of s.p.sigils) {
        const r = el(`<div class="dc-item sig"><b>${esc(tname(SIGILS[sg.id].name))}</b><span class="tag">Stufe ${sg.lv}/${SIGILS[sg.id].max}</span><button class="dc-b sm" data-a="+">+</button><button class="dc-b sm danger" data-a="x">Entfernen</button></div>`);
        r.querySelector('[data-a="+"]').onclick = () => this.run('sigil.add', { id: sg.id });
        r.querySelector('[data-a=x]').onclick = () => this.run('sigil.remove', { id: sg.id });
        be.appendChild(r);
      }
      m.appendChild(be);
      m.appendChild(this.grid(['glyph.add', 'sigil.add'], { compact: true }));
      m.appendChild(this.section('Relikte', ` <small>${s.p.relics.length} aktiv</small>`));
      const rl = el('<div class="dc-chiplist"></div>');
      for (const id of s.p.relics) { const c = el(`<button class="dc-pill" title="Entfernen">${esc(tname(RELICS[id].name))} <i>×</i></button>`); c.onclick = () => this.run('relic.remove', { id }); rl.appendChild(c); }
      if (!s.p.relics.length) rl.innerHTML = '<span class="dc-empty">keine</span>';
      m.appendChild(rl);
      m.appendChild(this.grid(['relic.add', 'relic.offer'], { compact: true }));
      m.appendChild(this.section('Werte-Modifikatoren'));
      m.appendChild(this.grid(['stat.mod', 'stat.clear'], { compact: true }));
    } else m.appendChild(el('<p class="dc-empty">Keine aktive Reise – Reise-Werte sind erst im Spiel editierbar. Profilwerte unten sind immer verfügbar.</p>'));

    const p = this.game.profile;
    m.appendChild(this.section('Profil – Fortschritt', p.testSave ? ' <span class="chip warn">TESTSPIELSTAND</span>' : ''));
    m.appendChild(this.grid(['profile.dust', 'profile.gloom', 'profile.talentsAll', 'profile.codex'], { compact: true }));
    m.appendChild(this.section('Laternen'));
    const ll = el('<div class="dc-chiplist"></div>');
    for (const id of LANTERN_ORDER) { const on = p.unlocks.lanterns.includes(id); const c = el(`<button class="dc-pill ${on ? 'on' : ''}">${esc(id)}</button>`); c.onclick = () => this.run('profile.lantern', { id, unlocked: !on }); ll.appendChild(c); }
    m.appendChild(ll);
    m.appendChild(this.section('Sterne (Konstellation)'));
    const tl = el('<div class="dc-talents"></div>');
    for (const id of Object.keys(TALENTS)) {
      const t = TALENTS[id], r = p.talents[id] | 0;
      const row = el(`<label class="dc-talent"><span>${esc(tname(t.name))}</span><select>${Array.from({ length: t.max + 1 }, (_, i) => `<option ${i === r ? 'selected' : ''}>${i}</option>`).join('')}</select></label>`);
      row.querySelector('select').onchange = (e) => this.run('profile.talent', { id, rank: +e.target.value });
      tl.appendChild(row);
    }
    m.appendChild(tl);
    m.appendChild(this.section('Erfolge', ` <small>${Object.keys(p.achievements).length}/${ACHIEVEMENTS.length}</small>`));
    const al = el('<div class="dc-chiplist"></div>');
    for (const a of ACHIEVEMENTS) { const on = !!p.achievements[a.id]; const c = el(`<button class="dc-pill ${on ? 'on' : ''}" title="${esc(tname(a.desc))}">${esc(tname(a.name))}</button>`); c.onclick = () => this.run('profile.achievement', { id: a.id, on: !on }); al.appendChild(c); }
    m.appendChild(al);
  }
  editValue(btn, field, nm) {
    btn.innerHTML = `<span>${esc(nm)}</span><input type="number" inputmode="decimal" step="any">`;
    const i = btn.querySelector('input');
    const s = this.game.devHost.getRun();
    const cur = { hp: s?.p.hp, glimmer: s?.p.glimmer, level: s?.p.level, xp: 0, rerolls: s?.rerolls, banishes: s?.banishes, revives: s?.revives, dashCharges: s?.p.dashCharges, gloom: s?.gloom, stageTime: s?.st }[field];
    i.value = field === 'hp' || field === 'stageTime' ? (+cur).toFixed(0) : cur;
    i.focus(); i.select();
    const commit = async () => {
      if (i.value === '' || i.dataset.done) return;
      i.dataset.done = 1;
      await this.run('res.set', { field, mode: field === 'xp' ? 'add' : 'set', value: i.value });
      this.renderMain();
    };
    i.addEventListener('keydown', (e) => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') { i.dataset.done = 1; this.renderMain(); } });
    i.addEventListener('blur', commit);
    btn.onclick = null;
  }
  /** Updates values with change animation. */
  liveValues() {
    if (!this.panel) return;
    const s = this.game.devHost.getRun();
    if (!s) return;
    const v = { hp: `${s.p.hp.toFixed(0)}/${s.S.maxHp}`, glimmer: s.p.glimmer, level: s.p.level, xp: `${s.p.xp.toFixed(0)}/${s.p.xpNext}`, rerolls: s.rerolls, banishes: s.banishes, revives: s.revives, dashCharges: `${s.p.dashCharges}/${s.S.dashCharges}`, gloom: s.gloom, stageTime: s.st.toFixed(0) + ' s' };
    this.panel.querySelectorAll('[data-live]').forEach((b) => {
      const k = b.dataset.live, nv = String(v[k]);
      if (b.textContent !== nv) {
        const up = parseFloat(nv) > parseFloat(b.textContent);
        if (b.textContent !== '–') { b.classList.remove('up', 'down'); void b.offsetWidth; b.classList.add(up ? 'up' : 'down'); }
        b.textContent = nv;
      }
    });
  }

  tab_content(m) {
    m.appendChild(this.section('Inhaltskatalog'));
    const kinds = ['alle', 'glyph', 'sigil', 'relic', 'enemy', 'boss', 'biome', 'lantern', 'event', 'trigger'];
    const bar = el(`<div class="dc-filter"><input type="search" placeholder="Inhalt suchen …" value="${esc(this.catQ)}"><div class="seg">${kinds.map((k) => `<button data-k="${k}" class="${k === this.catKind ? 'on' : ''}">${k}</button>`).join('')}</div></div>`);
    const list = el('<div class="dc-cat"></div>');
    const draw = () => {
      const q = this.catQ.toLowerCase();
      const items = this.api.catalogue().filter((x) => (this.catKind === 'alle' || x.kind === this.catKind) && (x.id + ' ' + x.name + ' ' + (x.tags || '')).toLowerCase().includes(q));
      list.innerHTML = '';
      for (const it of items.slice(0, 200)) {
        const [aid, args] = it.act, av = this.api.available(aid);
        const r = el(`<div class="dc-catrow"><span class="k ${it.kind}">${it.kind}</span><b>${esc(it.name)}</b><code>${esc(it.id)}</code>${it.tags ? `<small>${esc(it.tags)}</small>` : ''}<span class="sp"></span>
          <button class="dc-b sm" ${av.ok ? '' : `disabled title="${esc(av.why)}"`}>${esc(ACTIONS[aid].label)}</button>${it.act2 ? `<button class="dc-b sm ghost a2">Test-Reise</button>` : ''}</div>`);
        r.querySelector('.dc-b').onclick = () => this.run(aid, args);
        r.querySelector('.a2')?.addEventListener('click', () => this.run(it.act2[0], it.act2[1]));
        list.appendChild(r);
      }
      if (!items.length) list.innerHTML = '<p class="dc-empty">Nichts gefunden.</p>';
    };
    bar.querySelector('input').addEventListener('input', (e) => { this.catQ = e.target.value; draw(); });
    bar.querySelectorAll('.seg button').forEach((b) => b.onclick = () => { this.catKind = b.dataset.k; bar.querySelectorAll('.seg button').forEach((x) => x.classList.toggle('on', x === b)); draw(); });
    m.appendChild(bar); m.appendChild(list); draw();
    m.appendChild(this.section('Gebiete, Gegner & Objekte'));
    m.appendChild(this.grid(Object.keys(ACTIONS).filter((id) => ACTIONS[id].cat === 'content')));
  }

  tab_sim(m) {
    const sim = this.api.sim, s = this.game.devHost.getRun();
    const tr = el(`<div class="dc-transport">
      <button class="dc-b big pp">${sim.paused ? svg('play') + ' Fortsetzen' : svg('pause') + ' Pause'}</button>
      <button class="dc-b st1">${svg('step')} 1 Schritt</button><button class="dc-b st10">10</button><button class="dc-b st60">1 s</button>
      <div class="seg speed">${['0.1', '0.25', '0.5', '1', '2', '4', '8'].map((v) => `<button data-v="${v}" class="${+v === sim.timeScale ? 'on' : ''}">×${v}</button>`).join('')}</div>
      <div class="ff"><span>Vorspulen</span>${[10, 30, 60, 300].map((v) => `<button class="dc-b sm" data-ff="${v}">${v < 60 ? v + ' s' : v / 60 + ' min'}</button>`).join('')}</div>
      <div class="dc-simstat">${s ? `t = <b data-live-t>${s.t.toFixed(2)}</b> s · Gebietszeit ${s.st.toFixed(1)} s · ${s.en.length} Gegner` : 'Keine aktive Reise'}</div>
    </div>`);
    const need = !s;
    tr.querySelectorAll('button').forEach((b) => { if (need && !b.closest('.speed')) b.disabled = true; });
    tr.querySelector('.pp').onclick = () => this.run('sim.pause', { on: !sim.paused });
    tr.querySelector('.st1').onclick = () => this.run('sim.step', { frames: 1 });
    tr.querySelector('.st10').onclick = () => this.run('sim.step', { frames: 10 });
    tr.querySelector('.st60').onclick = () => this.run('sim.step', { frames: 60 });
    tr.querySelectorAll('.speed button').forEach((b) => b.onclick = () => this.run('sim.speed', { value: b.dataset.v }));
    tr.querySelectorAll('[data-ff]').forEach((b) => b.onclick = () => this.run('sim.forward', { seconds: +b.dataset.ff, input: 'bot', auto: true }));
    m.appendChild(this.section('Zeitsteuerung'));
    m.appendChild(tr);
    m.appendChild(this.section('Ereignisse, Fortschritt & Schwierigkeit'));
    m.appendChild(this.grid(Object.keys(ACTIONS).filter((id) => ACTIONS[id].cat === 'sim' && !['sim.pause', 'sim.speed'].includes(id))));
    if (s) {
      m.appendChild(this.section('Aktive Live-Parameter'));
      m.appendChild(el(`<div class="dc-kv">${s.tune ? Object.entries(s.tune).map(([k, v]) => `<span><i>${k}</i>×${v}</span>`).join('') : '<span>alle Standard (×1)</span>'}</div>`));
    }
  }

  tab_inspect(m) {
    const wrap = el(`<div class="dc-insp">
      <div class="dc-sections"></div>
      <h3 class="dc-h">Rohzustand durchsuchen</h3>
      <div class="dc-filter"><input type="search" class="rawq" placeholder="Pfad oder Wert, z. B. p.hp, boss, glimmer" value="${esc(this.rawQ)}"><div class="seg rawsrc"><button data-src="run" class="on">Reise</button><button data-src="profile">Profil</button></div></div>
      <div class="dc-raw"></div>
      <h3 class="dc-h">Protokoll <small>Aktionen, Fehler, Warnungen, Ereignisse, Zustandsänderungen</small></h3>
      <div class="dc-filter"><input type="search" class="logq" placeholder="Protokoll filtern" value="${esc(this.logFilter.q)}"><div class="seg logk">${['action', 'error', 'warn', 'event', 'state'].map((k) => `<button data-k="${k}" class="${this.logFilter.kinds.has(k) ? 'on' : ''}">${{ action: 'Aktionen', error: 'Fehler', warn: 'Warnungen', event: 'Ereignisse', state: 'Zustand' }[k]}</button>`).join('')}</div><button class="dc-b sm ghost exportlog">Export</button></div>
      <div class="dc-log"></div>
    </div>`);
    m.appendChild(wrap);
    this.rawSrc = this.rawSrc || 'run';
    wrap.querySelector('.rawq').addEventListener('input', (e) => { this.rawQ = e.target.value; this.renderRaw(); });
    wrap.querySelectorAll('.rawsrc button').forEach((b) => { b.classList.toggle('on', b.dataset.src === this.rawSrc); b.onclick = () => { this.rawSrc = b.dataset.src; wrap.querySelectorAll('.rawsrc button').forEach((x) => x.classList.toggle('on', x === b)); this.renderRaw(); }; });
    wrap.querySelector('.logq').addEventListener('input', (e) => { this.logFilter.q = e.target.value; this.renderLog(); });
    wrap.querySelectorAll('.logk button').forEach((b) => b.onclick = () => { const k = b.dataset.k; if (this.logFilter.kinds.has(k)) this.logFilter.kinds.delete(k); else this.logFilter.kinds.add(k); b.classList.toggle('on'); this.renderLog(); });
    wrap.querySelector('.exportlog').onclick = () => download(`emberwake-log-${Date.now()}.json`, JSON.stringify(this.api.log, null, 1), 'application/json');
    this.renderInspector(true); this.renderRaw(); this.renderLog();
  }
  renderInspector() {
    const box = this.panel?.querySelector('.dc-sections');
    if (!box) return;
    const secs = inspectorSections(this.game.devHost.getRun(), this.game.profile, this.game);
    const q = (this.panel.querySelector('.dc-search input')?.value || '').toLowerCase();
    box.innerHTML = secs.map((s) => `<div class="dc-sec"><h4>${esc(s.title)}</h4>${s.rows.filter((r) => !q || (r.k + r.v).toLowerCase().includes(q)).map((r) => `<div class="r ${r.cls}"><span>${esc(r.k)}</span><b>${esc(r.v)}</b></div>`).join('')}</div>`).join('');
    if (this.rawSrc === 'run' && this.rawQ) this.renderRaw();
  }
  renderRaw() {
    const box = this.panel?.querySelector('.dc-raw');
    if (!box) return;
    const src = this.rawSrc === 'profile' ? this.game.profile : this.game.devHost.getRun();
    if (!src) { box.innerHTML = '<p class="dc-empty">Keine aktive Reise.</p>'; return; }
    const q = this.rawQ.toLowerCase();
    const lines = flatten(src).filter(([k, v]) => !q || k.toLowerCase().includes(q) || String(v).toLowerCase().includes(q));
    box.innerHTML = lines.slice(0, 250).map(([k, v]) => `<div><code>${esc(k)}</code><b>${esc(typeof v === 'number' ? +v.toFixed(4) : JSON.stringify(v))}</b></div>`).join('') + (lines.length > 250 ? `<p class="dc-empty">… ${lines.length - 250} weitere – Suche verfeinern</p>` : '') || '<p class="dc-empty">Keine Treffer.</p>';
  }
  logLine(e) {
    const t = new Date(e.time).toLocaleTimeString();
    return `<div class="l ${e.kind}"><time>${t}</time><i>${e.kind}</i><span>${esc(e.msg)}</span></div>`;
  }
  renderLog() {
    const box = this.panel?.querySelector('.dc-insp .dc-log');
    if (!box) return;
    const q = this.logFilter.q.toLowerCase();
    const items = this.api.log.filter((e) => this.logFilter.kinds.has(e.kind) && (!q || e.msg.toLowerCase().includes(q))).slice(-200).reverse();
    box.innerHTML = items.map((e) => this.logLine(e)).join('') || '<p class="dc-empty">Keine Einträge.</p>';
  }

  tab_perf(m) {
    m.appendChild(el(`<div class="dc-perf">
      <canvas class="graph" width="720" height="140"></canvas>
      <div class="legend"><span class="sim">Simulation</span><span class="ren">Rendering</span><span class="ui">UI/HUD</span><span class="fr">Frame gesamt</span><span>Linien: 16,7 ms (60 FPS), 33 ms (30 FPS)</span></div>
      <div class="dc-metrics"></div>
      <div class="row"><button class="dc-b sm swref">Service-Worker/Cache neu abfragen</button>${['auto', 'low', 'medium', 'high'].map((q) => `<button class="dc-b sm ghost q" data-q="${q}">Qualität: ${q}</button>`).join('')}</div>
    </div>`));
    m.querySelector('.swref').onclick = () => this.perf.refreshAsync(true).then(() => this.renderPerf());
    m.querySelectorAll('.q').forEach((b) => b.onclick = () => { this.game.settings.quality = b.dataset.q; this.game.applySettings(); this.api.record('action', 'Grafikqualität: ' + b.dataset.q); this.toast('ok', 'Grafikqualität: ' + b.dataset.q); });
    this.perf.refreshAsync(true).then(() => this.renderPerf());
  }
  renderPerf() {
    const c = this.panel?.querySelector('.dc-perf .graph');
    if (!c) return;
    const g = c.getContext('2d'), W = c.width, H = c.height, F = this.perf.frames, sc = H / 40;
    g.clearRect(0, 0, W, H);
    g.strokeStyle = 'rgba(160,255,190,.25)'; g.setLineDash([4, 4]);
    for (const ms of [16.7, 33.3]) { g.beginPath(); g.moveTo(0, H - ms * sc); g.lineTo(W, H - ms * sc); g.stroke(); }
    g.setLineDash([]);
    const bw = W / this.perf.max;
    F.forEach((f, i) => {
      let y = H;
      for (const [k, col] of [['sim', '#5fe0ff'], ['render', '#ffb347'], ['ui', '#c08bff']]) { const h = Math.min(H, f[k] * sc); g.fillStyle = col; g.fillRect(i * bw, y - h, bw - 0.5, h); y -= h; }
      g.fillStyle = '#e9ffe9'; g.fillRect(i * bw, H - Math.min(H, f.dt * 1000 * sc) - 1, bw, 2);
    });
    const st = this.perf.stats() || {}, game = this.game, s = game.devHost.getRun(), r = game.renderer, a = game.audio;
    const L = PerfMonitor.loadTimes(), mem = PerfMonitor.memory(), sw = this.perf.sw;
    const kv = [
      ['FPS', st.fps ? st.fps.toFixed(1) : NA], ['Frame Ø / p95 / max', `${fmtMs(st.frameAvg)} / ${fmtMs(st.frameP95)} / ${fmtMs(st.frameMax)}`],
      ['Simulation Ø', fmtMs(st.sim)], ['Simulationsschritte/Frame', st.steps != null ? st.steps.toFixed(2) : NA], ['Rendering Ø', fmtMs(st.render)], ['UI/HUD Ø', fmtMs(st.ui)],
      ['Spielobjekte', s ? `${s.en.length} Gegner, ${s.pr.length + s.ep.length} Geschosse, ${s.pk.length} Pickups, ${r.parts?.list?.length ?? r.parts?.n ?? NA} Partikel` : (game.demo ? `Demo: ${game.demo.en.length} Gegner` : NA)],
      ['Grafikqualität', `${game.quality} (Einstellung: ${game.settings.quality})`], ['Auflösung', `${r.W}×${r.H} px (DPR ${r.dpr?.toFixed(2)}), Lightmap ${r.lm ? r.lm.width + '×' + r.lm.height : NA}`],
      ['Ladezeit (TTFB / DOM / load)', `${fmtMs(L.ttfb)} / ${fmtMs(L.dcl)} / ${fmtMs(L.load)}`], ['Spielstart (Boot)', fmtMs(L.boot)], ['Übertragung', L.fromCache ? 'aus Cache (0 B)' : fmtB(L.transfer)],
      ['JS-Speicher', mem ? `${fmtB(mem.used)} / ${fmtB(mem.total)} (Limit ${fmtB(mem.limit)})` : NA + ' (nur Chromium)'],
      ['Speicherplatz (Origin)', sw.storage ? `${fmtB(sw.storage.usage)} von ${fmtB(sw.storage.quota)}` : NA],
      ['Service Worker', sw.supported ? `${sw.state}${sw.controller ? ', steuert Seite' : ', steuert Seite nicht'}${sw.waiting ? ', Update wartet' : ''}` : 'nicht unterstützt'],
      ['Caches', sw.caches.length ? sw.caches.map((x) => `${x.name} (${x.entries})`).join(', ') : 'keine'],
      ['Audio-Engine', a.ctx ? `${a.ctx.state}, ${a.ctx.sampleRate} Hz, Latenz ${a.ctx.baseLatency != null ? (a.ctx.baseLatency * 1000).toFixed(1) + ' ms' : NA}, Stimmung ${a.mood}, Intensität ${a.intensity.toFixed(2)}` : 'nicht initialisiert (wartet auf Interaktion)'],
      ['Online', navigator.onLine ? 'ja' : 'nein (offline)'],
    ];
    const box = this.panel.querySelector('.dc-metrics');
    box.innerHTML = kv.map(([k, v]) => `<div class="r ${String(v).startsWith(NA) ? 'na' : ''}"><span>${k}</span><b>${esc(v)}</b></div>`).join('');
    this.perf.refreshAsync(false);
  }

  tab_saves(m) {
    const g = this.game, active = g.settings.activeSlot | 0;
    m.appendChild(this.section('Test-Spielstände', ` <small>Namensraum ${esc(getNamespace())} – getrennt von regulären Ständen</small>`));
    const slots = el('<div class="dc-slots"></div>');
    for (let i = 0; i < SLOTS; i++) {
      const p = i === active ? g.profile : loadSlot(i);
      const v = p ? validateProfile(p) : null;
      const c = el(`<div class="dc-slot ${i === active ? 'active' : ''}"><div class="h"><b>Test-Slot ${i + 1}</b>${i === active ? '<span class="chip">aktiv</span>' : ''}${p?.testSave ? '<span class="chip warn">TEST</span>' : ''}${v ? `<span class="chip ${v.ok ? 'good' : 'bad'}">${v.ok ? 'gültig' : v.errors.length + ' Fehler'}</span>` : ''}</div>
        <div class="d">${p ? `${esc(p.name)} · ${p.dust} ✦ · ${p.stats.runs} Reisen · ${p.unlocks.lanterns.length} Laternen · Düsternis ${p.unlocks.gloom}${p.suspended ? ' · Reise gespeichert' : ''}` : 'leer'}</div>
        <div class="a"><button class="dc-b sm" data-a="act" ${i === active || g.mode === 'run' ? 'disabled' : ''}>Aktivieren</button><button class="dc-b sm ghost" data-a="dup" ${p ? '' : 'disabled'}>Duplizieren →</button><button class="dc-b sm ghost" data-a="val" ${p ? '' : 'disabled'}>Prüfen</button><button class="dc-b sm ghost" data-a="json" ${p ? '' : 'disabled'}>Daten</button><button class="dc-b sm danger" data-a="del" ${p ? '' : 'disabled'}>Löschen</button></div></div>`);
      c.querySelector('[data-a=act]').onclick = () => this.run('save.switch', { slot: i + 1 });
      c.querySelector('[data-a=dup]').onclick = () => this.run('save.duplicate', { from: i + 1, to: ((i + 1) % SLOTS) + 1 });
      c.querySelector('[data-a=val]').onclick = async () => { const r = await this.run('save.validate', { which: i === active ? 'aktiv' : 'test' + (i + 1) }); if (r?.ok) this.showOut(m, 'Validierung Test-Slot ' + (i + 1), r.data); };
      c.querySelector('[data-a=json]').onclick = () => this.showOut(m, 'Rohdaten Test-Slot ' + (i + 1), p);
      c.querySelector('[data-a=del]').onclick = () => this.run('save.deleteSlot', { slot: i + 1 });
      slots.appendChild(c);
    }
    m.appendChild(slots);
    m.appendChild(this.section('Reguläre Spielstände', ' <small>nur lesend – werden nie verändert</small>'));
    const reg = el('<div class="dc-slots"></div>');
    for (let i = 0; i < SLOTS; i++) {
      const p = readRegularSlot(i);
      const c = el(`<div class="dc-slot ro"><div class="h"><b>Regulär ${i + 1}</b>${p?.corrupt ? '<span class="chip bad">beschädigt</span>' : ''}</div><div class="d">${p && !p.corrupt ? `${esc(p.name)} · ${p.dust} ✦ · ${p.stats.runs} Reisen` : p ? 'nicht lesbar' : 'leer'}</div>
        <div class="a"><button class="dc-b sm ghost" data-a="copy" ${p && !p.corrupt ? '' : 'disabled'}>Als Test kopieren → aktiver Slot</button><button class="dc-b sm ghost" data-a="val" ${p ? '' : 'disabled'}>Prüfen</button></div></div>`);
      c.querySelector('[data-a=copy]').onclick = () => this.run('save.copyRegular', { from: i + 1, to: active + 1 });
      c.querySelector('[data-a=val]').onclick = async () => { const r = await this.run('save.validate', { which: 'regulär' + (i + 1) }); if (r?.ok) this.showOut(m, 'Validierung regulär ' + (i + 1), r.data); };
      reg.appendChild(c);
    }
    m.appendChild(reg);
    m.appendChild(this.section('Snapshots'));
    const sn = el('<div class="dc-snaps"></div>');
    const list = this.api.listSnapshots();
    sn.innerHTML = list.length ? '' : '<p class="dc-empty">Keine Snapshots.</p>';
    for (const x of list) {
      const r = el(`<div class="dc-catrow"><b>${esc(x.name)}</b><small>${new Date(x.created).toLocaleString()} · ${(x.size / 1024).toFixed(0)} KB${x.hasRun ? ' · mit Reise' : ''}</small><span class="sp"></span><button class="dc-b sm">Wiederherstellen</button><button class="dc-b sm danger">Löschen</button></div>`);
      const [b1, b2] = r.querySelectorAll('button');
      b1.onclick = () => this.run('save.restore', { id: x.id });
      b2.onclick = () => this.run('save.deleteSnapshot', { id: x.id });
      sn.appendChild(r);
    }
    m.appendChild(sn);
    m.appendChild(this.grid(['save.snapshot']));
    m.appendChild(this.section('Fortschrittsstufen vorbereiten'));
    const pr = el('<div class="dc-tiles"></div>');
    for (const [id, P] of Object.entries(PRESETS)) { const t = el(`<button class="dc-tile"><b>${esc(P.label)}</b><small>${esc(P.desc)} → aktiver Slot</small></button>`); t.onclick = () => this.run('save.preset', { preset: id, slot: active + 1 }); pr.appendChild(t); }
    m.appendChild(pr);
    m.appendChild(this.section('Export / Import'));
    const io = el(`<div class="dc-io"><div class="row"><button class="dc-b sm exp">Datei exportieren</button><button class="dc-b sm copy">Text kopieren</button><button class="dc-b sm ghost file">Datei importieren</button><input type="file" class="hidden" accept=".json,text/plain"></div></div>`);
    io.querySelector('.exp').onclick = () => { const r = this.api.exec('save.export'); if (r.ok) download(`emberwake-test-${Date.now()}.json`, r.data.text, 'application/json'); };
    io.querySelector('.copy').onclick = async () => { const r = this.api.exec('save.export'); try { await navigator.clipboard.writeText(r.data.text); this.toast('ok', 'In Zwischenablage kopiert'); } catch { this.showOut(m, 'Export-Text', r.data.text); } };
    const fi = io.querySelector('input[type=file]');
    io.querySelector('.file').onclick = () => fi.click();
    fi.onchange = async () => { const f = fi.files[0]; if (f) await this.run('save.import', { text: await f.text() }); };
    m.appendChild(io);
    m.appendChild(this.grid(['save.import', 'save.migrationTest', 'save.scan', 'save.factoryReset'], { onResult: (r) => r.data && this.showOut(m, 'Ergebnis', r.data) }));
  }
  showOut(m, title, data) {
    m.querySelector('.dc-out')?.remove();
    const o = el(`<div class="dc-out"><div class="h"><b>${esc(title)}</b><button class="dc-b sm ghost">Schließen</button></div><pre>${esc(typeof data === 'string' ? data : JSON.stringify(data, null, 2))}</pre></div>`);
    o.querySelector('button').onclick = () => o.remove();
    m.prepend(o);
    m.scrollTop = 0;
  }

  tab_check(m) {
    const box = el(`<div class="dc-check"><div class="row"><button class="dc-b big go">${svg('check')} Vollständige Systemprüfung</button><button class="dc-b sm ghost json" ${this.report ? '' : 'disabled'}>Bericht JSON</button><button class="dc-b sm ghost md" ${this.report ? '' : 'disabled'}>Bericht Markdown</button></div>
      <p class="dc-empty">Prüft Engine, Ressourcen, Progression, Freischaltungen, Speicherstände, Ereignisse, UI, Audio, Offline-Funktion und alle Entwickleraktionen. Spielstand-relevante Prüfungen laufen in einer isolierten Testumgebung; reguläre Spielstände werden per Fingerabdruck auf Unverändertheit geprüft.</p>
      <div class="bar"><i></i></div><div class="sum"></div><div class="res"></div></div>`);
    m.appendChild(box);
    const draw = () => {
      const rep = this.report;
      if (!rep) return;
      box.querySelector('.sum').innerHTML = ['pass', 'warn', 'fail', 'na'].map((k) => `<span class="pill ${k}">${rep.summary[k]} ${STATUS[k]}</span>`).join('') + `<small>${rep.durationMs} ms · ${new Date(rep.date).toLocaleString()}</small>`;
      let html = '', grp = '';
      for (const r of rep.results) {
        if (r.group !== grp) { grp = r.group; html += `<h4>${esc(grp)}</h4>`; }
        html += `<div class="cr ${r.status}"><i>${STATUS[r.status]}</i><b>${esc(r.name)}</b><span>${esc(r.detail)}</span><small>${r.ms} ms</small></div>`;
      }
      box.querySelector('.res').innerHTML = html;
      box.querySelector('.json').disabled = false; box.querySelector('.md').disabled = false;
    };
    box.querySelector('.go').onclick = async () => {
      const b = box.querySelector('.go'); b.disabled = true;
      const bar = box.querySelector('.bar i');
      box.querySelector('.res').innerHTML = '';
      this.api.record('action', 'Systemprüfung gestartet');
      const rep = await runSystemCheck({ env: 'browser', game: this.game, onProgress: (d, n, r) => {
        bar.style.width = (d / n * 100) + '%';
        box.querySelector('.res').insertAdjacentHTML('beforeend', `<div class="cr ${r.status}"><i>${STATUS[r.status]}</i><b>${esc(r.name)}</b><span>${esc(r.detail)}</span><small>${r.ms} ms</small></div>`);
      } });
      this.report = rep; b.disabled = false;
      this.api.record(rep.summary.fail ? 'error' : rep.summary.warn ? 'warn' : 'action', `Systemprüfung: ${rep.summary.pass} bestanden, ${rep.summary.warn} Warnungen, ${rep.summary.fail} fehlgeschlagen, ${rep.summary.na} nicht prüfbar`);
      this.toast(rep.summary.fail ? 'err' : rep.summary.warn ? 'warn' : 'ok', `Systemprüfung: ${rep.summary.pass} bestanden, ${rep.summary.fail} fehlgeschlagen`);
      draw();
    };
    box.querySelector('.json').onclick = () => download(`emberwake-diagnose-${Date.now()}.json`, JSON.stringify(this.report, null, 2), 'application/json');
    box.querySelector('.md').onclick = () => download(`emberwake-diagnose-${Date.now()}.md`, reportToMarkdown(this.report), 'text/markdown');
    draw();
  }
}

function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}
export { exportProfile };
