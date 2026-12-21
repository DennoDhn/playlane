import { L, el, $, esc, glyphIcon, sigilIcon, relicIcon, uiIcon, SVG, haptic } from './dom.js';
import { tr, t } from '../core/i18n.js';
import { GLYPHS, SIGILS, TAGS, GLYPH_MAX_LV } from '../data/glyphs.js';
import { RELICS } from '../data/relics.js';
import { BIOMES, PATH_MODS } from '../data/biomes.js';
import { BOSSES } from '../data/bosses.js';
import { LANTERNS } from '../data/lanterns.js';
import { LORE } from '../data/lore.js';
import { ACHIEVEMENTS } from '../data/achievements.js';
import { fmtTime } from '../core/math.js';
import { glyphParams } from '../sim/weapons.js';
import { midnight } from '../sim/director.js';
import { resolve, rerollLevel, banishOption } from '../sim/choices.js';
import { Terrain } from '../render/terrain.js';
import { domCanvas } from '../render/canvas.js';
import { glowSprite } from '../render/sprites.js';

export class Hud {
  constructor(game, root) {
    this.game = game;
    this.root = root;
    this.el = null;
    this.modalEl = null;
    this.modalKind = null;
    this.lastBuild = '';
    this.tick = 0;
  }
  mount() {
    this.unmount();
    const touch = matchMedia('(pointer: coarse)').matches;
    this.el = el(`<div id="hud">
      <div class="xpbar"><i></i></div>
      <div class="top">
        <div>
          <div class="hpwrap"><div class="lvl">1</div><div><div class="hpbar"><i></i><b></b></div><div class="dashpips"></div></div></div>
        </div>
        <div class="center-info"><div class="time">0:00</div><div class="stage"></div><div class="braz"></div><div class="midnight"></div></div>
        <div class="right-info">
          <button class="icon-btn pausebtn" aria-label="Pause">${SVG.pause}</button>
          <div class="row"><span class="chip"><img src="${uiIcon('glimmer', '#ffd34d')}" alt="">&nbsp;<span class="gl">0</span></span></div>
          <div class="row"><span class="chip small kills">0</span></div>
        </div>
      </div>
      <div class="bossbar hidden"><div class="nm"></div><div class="bar"><u></u><i></i></div></div>
      <div class="build"><div class="row glyphs"></div><div class="row sigils"></div></div>
      <div class="toasts"></div>
      ${touch ? `<button class="dashbtn" aria-label="Dash">${SVG.dash}</button>` : ''}
      <div class="fps hidden"></div>
    </div>`);
    this.root.appendChild(this.el);
    this.q = (s) => this.el.querySelector(s);
    this.q('.pausebtn').addEventListener('click', () => this.game.togglePause());
    const db = this.q('.dashbtn');
    if (db) {
      const go = (e) => { e.preventDefault(); e.stopPropagation(); this.game.input.dash(); haptic(8); };
      db.addEventListener('pointerdown', go);
    }
    this.lastBuild = '';
  }
  unmount() { this.el?.remove(); this.el = null; this.closeModal(); }

  update(s, dt) {
    if (!this.el) return;
    const p = s.p, S = s.S;
    this.q('.xpbar i').style.width = `${(p.xp / p.xpNext) * 100}%`;
    const hpk = Math.max(0, p.hp / S.maxHp);
    this.q('.hpbar i').style.transform = `scaleX(${hpk})`;
    this.q('.hpbar').classList.toggle('low', hpk < 0.3);
    this.tick += dt;
    if (this.tick < 0.1) return;
    this.tick = 0;
    this.q('.hpbar b').textContent = `${Math.ceil(p.hp)} / ${S.maxHp}`;
    this.q('.lvl').textContent = p.level;
    this.q('.time').textContent = fmtTime(s.t);
    this.q('.stage').textContent = `${s.mode === 'endless' && s.stage > 5 ? '∞ ' : ''}${s.stage} · ${tr(BIOMES[s.biome].name)}`;
    this.q('.gl').textContent = p.glimmer;
    this.q('.kills').textContent = `✦ ${s.stats.kills}`;
    const pips = this.q('.dashpips');
    if (pips.children.length !== S.dashCharges) pips.innerHTML = '<span></span>'.repeat(S.dashCharges);
    [...pips.children].forEach((c, i) => c.classList.toggle('on', i < p.dashCharges));
    const db = this.q('.dashbtn'); if (db) db.classList.toggle('cd', p.dashCharges <= 0);
    const br = this.q('.braz');
    const brs = s.br.map((b) => (b.lit ? 1 : 0)).join('');
    if (br.dataset.v !== brs) { br.dataset.v = brs; br.innerHTML = s.br.map((b) => `<span class="${b.lit ? 'on' : ''}"></span>`).join(''); }
    const mid = this.q('.midnight');
    if (s.phase === 'explore') {
      const left = midnight(s) - s.st;
      mid.textContent = left > 0 ? `${L('Mitternacht in', 'Midnight in')} ${fmtTime(left)}` : L('Mitternacht', 'Midnight');
    } else if (s.phase === 'cleared') mid.textContent = s.rift?.open ? t('enterRift') : L('Öffne die Truhe', 'Open the chest');
    else mid.textContent = '';
    // boss bar
    const bb = this.q('.bossbar');
    const boss = s.boss ? s.en.find((e) => e.id === s.boss) : null;
    if (boss) {
      bb.classList.remove('hidden');
      this.q('.bossbar .nm').textContent = tr(BOSSES[boss.bossId].name);
      const k = Math.max(0, boss.hp / boss.maxHp);
      this.q('.bossbar i').style.transform = `scaleX(${k})`;
      this.q('.bossbar u').style.transform = `scaleX(${k})`;
    } else bb.classList.add('hidden');
    // build
    const key = p.glyphs.map((g) => g.id + g.lv + g.evo).join() + '|' + p.sigils.map((x) => x.id + x.lv).join();
    if (key !== this.lastBuild) {
      this.lastBuild = key;
      this.q('.glyphs').innerHTML = p.glyphs.map((g) => `<div class="slot" data-g="${g.id}"><img src="${glyphIcon(g.id, g.evo, 72)}" alt=""><div class="cdm"></div><span class="lv">${g.evo ? '★' : g.lv}</span></div>`).join('');
      this.q('.sigils').innerHTML = p.sigils.map((x) => `<div class="slot"><img src="${sigilIcon(x.id, 72)}" alt=""><span class="lv">${x.lv}</span></div>`).join('');
    }
    for (const g of p.glyphs) {
      const node = this.q(`.slot[data-g="${g.id}"] .cdm`);
      if (!node) continue;
      const P = glyphParams(g);
      const k = P.cd ? Math.max(0, Math.min(1, g.cd / (P.cd * S.cd))) : 0;
      node.style.setProperty('--cd', `${k * 100}%`);
    }
    const fps = this.q('.fps');
    fps.classList.toggle('hidden', !this.game.settings.showFps);
    if (this.game.settings.showFps) fps.textContent = `${this.game.fps.toFixed(0)} fps · ${s.en.length} en · ${s.pr.length + s.ep.length} pr`;
  }

  // ---------------- fx-driven feedback ----------------
  onFx(s, list) {
    for (const f of list) {
      switch (f.k) {
        case 'banner': this.banner(bannerText(f.text, s)); break;
        case 'bossIntro': this.banner([tr(BOSSES[f.id].name), tr(BOSSES[f.id].title)], 'boss'); haptic(40); break;
        case 'stageStart': this.banner([tr(BIOMES[f.biome].name), tr(BIOMES[f.biome].sub)]); break;
        case 'lore': this.toast(uiIcon('lantern', '#ffe08a'), L('Erinnerung gefunden', 'Memory found'), tr(LORE[f.id]).slice(0, 60) + '…'); break;
        case 'rescue': this.toast(uiIcon('lantern', LANTERNS[f.lantern].col), L('Laterne befreit!', 'Lantern freed!'), tr(LANTERNS[f.lantern].name)); break;
        case 'secret': this.toast(uiIcon('star', '#9ff0ff'), L('Geheimnis entdeckt', 'Secret discovered'), f.id === 'bells' ? tr(RELICS.bellkeeper.name) : L('Der Mondbrunnen', 'The moonwell')); break;
        case 'evolve': this.toast(glyphIcon(f.id, true, 72), L('Evolution!', 'Evolution!'), tr(GLYPHS[f.id].evoName)); break;
        case 'chestSmall': if (f.result && f.result.id) this.toast(f.result.type.includes('sigil') ? sigilIcon(f.result.id, 72) : glyphIcon(f.result.id, f.result.type === 'evo', 72), L('Truhe', 'Chest'), resultText(f.result)); break;
        case 'hurt': haptic(25); break;
        case 'level': haptic(15); break;
      }
    }
  }
  banner(lines, cls = '') {
    if (!this.el || !lines) return;
    this.el.querySelector('.banner')?.remove();
    const b = el(`<div class="banner ${cls}"><div class="b1">${esc(lines[0])}</div>${lines[1] ? `<div class="b2">${esc(lines[1])}</div>` : ''}</div>`);
    this.el.appendChild(b);
    setTimeout(() => b.remove(), 2700);
  }
  toast(icon, t1, t2) {
    const box = this.el ? this.q('.toasts') : this.game.toastBox();
    if (!box) return;
    const n = el(`<div class="toast panel"><img src="${icon}" alt=""><div><div class="t1">${esc(t1)}</div><div class="t2">${esc(t2 || '')}</div></div></div>`);
    box.appendChild(n);
    setTimeout(() => n.remove(), 4300);
  }

  // ---------------- modals ----------------
  closeModal() { this.modalEl?.remove(); this.modalEl = null; this.modalKind = null; }
  showModal(s) {
    const P = s.pause;
    if (!P) return;
    const sig = P.kind + JSON.stringify(P.options || P.results || P.ev || '');
    if (this.modalKind === sig) return;
    this.closeModal();
    this.modalKind = sig;
    const g = this.game;
    let m;
    const done = (action, arg) => {
      resolve(s, action, arg);
      g.audio.sfx('uiConfirm');
      haptic(10);
      this.closeModal();
    };
    switch (P.kind) {
      case 'levelup': {
        m = el(`<div class="modal"><h2>${t('levelUp')}</h2><div class="sub">${L('Stufe', 'Level')} ${s.p.level} · ${t('chooseOne')}</div><div class="cards"></div>
          <div class="actions">
            <button class="btn small ghost reroll" ${s.rerolls > 0 ? '' : 'disabled'}><img class="ico" src="${uiIcon('reroll')}" alt="">${t('reroll')} (${s.rerolls})</button>
            <button class="btn small ghost banishbtn" ${s.banishes > 0 ? '' : 'disabled'}><img class="ico" src="${uiIcon('banish', '#ff6a7a')}" alt="">${t('banish')} (${s.banishes})</button>
          </div></div>`);
        const cards = m.querySelector('.cards');
        let banishMode = false;
        P.options.forEach((o, i) => {
          const c = el(optionCard(s, o));
          c.addEventListener('click', () => {
            if (banishMode) { if (banishOption(s, i)) { g.audio.sfx('deny'); this.modalKind = null; this.showModal(s); } return; }
            if (o.type === 'evo') g.audio.sfx('evolve');
            done('pick', i);
          });
          c.addEventListener('pointerenter', () => g.audio.sfx('uiHover'));
          cards.appendChild(c);
        });
        m.querySelector('.reroll').addEventListener('click', () => { if (rerollLevel(s)) { g.audio.sfx('uiOpen'); this.modalKind = null; this.showModal(s); } });
        m.querySelector('.banishbtn').addEventListener('click', (e) => {
          banishMode = !banishMode;
          e.currentTarget.classList.toggle('primary', banishMode);
          m.querySelector('.sub').textContent = banishMode ? L('Wähle eine neue Glyphe oder ein Siegel zum Verbannen', 'Pick a new glyph or sigil to banish') : t('chooseOne');
        });
        break;
      }
      case 'relic': {
        m = el(`<div class="modal"><h2>${t('relicChoice')}</h2><div class="sub">${L('Relikte verändern die Regeln deiner Reise', 'Relics bend the rules of your journey')}</div><div class="cards"></div></div>`);
        const cards = m.querySelector('.cards');
        P.options.forEach((id, i) => {
          const r = RELICS[id];
          const cls = !r ? '' : r.cursed ? 'cursed' : r.r === 3 ? 'legend' : r.r === 2 ? 'rare' : '';
          const c = el(`<button class="card ${cls}" style="${!r || r.r === 1 ? '--cc:#e8b766' : ''}"><img class="big" src="${relicIcon(id, 112)}" alt="">
            <div class="body"><div class="kind">${!r ? '' : r.cursed ? L('Verflucht', 'Cursed') : r.r === 3 ? L('Legendär', 'Legendary') : r.r === 2 ? L('Selten', 'Rare') : L('Relikt', 'Relic')}</div>
            <div class="nm">${r ? esc(tr(r.name)) : L('Wärme', 'Warmth')}</div><div class="ds">${r ? esc(tr(r.desc)) : L('Volle Heilung', 'Full heal')}</div></div></button>`);
          c.addEventListener('click', () => { g.audio.sfx('relic'); done('pick', i); });
          cards.appendChild(c);
        });
        break;
      }
      case 'chest': {
        m = el(`<div class="modal"><h2>${L('Die Reliquie öffnet sich', 'The reliquary opens')}</h2><div class="sub"></div><div class="cards"></div><div class="actions"><button class="btn primary">${L('Weiter', 'Continue')}</button></div></div>`);
        const cards = m.querySelector('.cards');
        for (const r of P.results) {
          if (r.type === 'glimmerGain') { cards.appendChild(el(`<div class="card" style="--cc:#ffd34d"><img class="big" src="${uiIcon('glimmer', '#ffd34d', 112)}" alt=""><div class="body"><div class="kind">${t('glimmer')}</div><div class="nm">+${r.v}</div></div></div>`)); continue; }
          cards.appendChild(el(optionCard(s, r, true)));
        }
        m.querySelector('.btn').addEventListener('click', () => done('ok'));
        g.audio.sfx('chest');
        break;
      }
      case 'merchant': {
        const ev = s.ev.find((e) => e.id === P.ev);
        m = el(`<div class="modal"><h2>${L('Der Mottenhändler', 'The Moth Peddler')}</h2><div class="sub">„${L('Glimmer gegen Licht. Ein fairer Tausch, nicht wahr?', 'Glimmer for light. A fair trade, isn\'t it?')}“ · <img src="${uiIcon('glimmer', '#ffd34d')}" style="width:14px;vertical-align:middle" alt=""> ${s.p.glimmer}</div><div class="shop"></div><div class="actions"><button class="btn">${t('leave')}</button></div></div>`);
        const shop = m.querySelector('.shop');
        ev.stock.forEach((it, i) => {
          const info = SHOP[it.id];
          const res = it.result && it.result.id ? ` → ${resultText(it.result)}` : '';
          const node = el(`<button class="shopitem ${it.sold ? 'sold' : ''} ${s.p.glimmer < it.price ? 'poor' : ''}"><img src="${uiIcon(info.icon, info.col, 96)}" alt=""><div><div class="nm" style="font-family:Cinzel;font-weight:700">${tr(info.name)}</div><div class="small muted">${tr(info.desc)}${esc(res)}</div></div><div class="price">${it.sold ? '✓' : it.price}</div></button>`);
          node.addEventListener('click', () => {
            if (it.sold || s.p.glimmer < it.price) { g.audio.sfx('deny'); return; }
            resolve(s, 'buy', i); g.audio.sfx('buy'); haptic(10);
            this.modalKind = null; this.showModal(s);
          });
          shop.appendChild(node);
        });
        m.querySelector('.actions .btn').addEventListener('click', () => done('close'));
        break;
      }
      case 'shrine': {
        m = el(`<div class="modal"><h2>${L('Schrein der Asche', 'Shrine of Ash')}</h2><div class="sub">${L('Ein Opfer für eine Gabe. Der Schrein ist geduldig.', 'An offering for a gift. The shrine is patient.')}</div><div class="cards"></div></div>`);
        const cards = m.querySelector('.cards');
        const opts = [
          ['blood', 'heart', '#ff4a5a', L('Blutopfer', 'Blood offering'), L('−15% max. Flamme für diese Reise. Erhalte ein Relikt.', '−15% max flame for this journey. Gain a relic.')],
          ['curse', 'void', '#b37bff', L('Fluch annehmen', 'Accept a curse'), L('Mehr Schatten & Eliten in diesem Gebiet. Relikt (auch verfluchte) + Glimmer.', 'More shades & elites in this region. A relic (cursed ones too) + glimmer.')],
          ['leave', 'banish', '#a59bb5', L('Weitergehen', 'Walk on'), L('Nichts geben, nichts nehmen.', 'Give nothing, take nothing.')],
        ];
        for (const [id, ic, col, nm, ds] of opts) {
          const c = el(`<button class="card" style="--cc:${col}"><img class="big" src="${uiIcon(ic, col, 112)}" alt=""><div class="body"><div class="nm">${nm}</div><div class="ds">${ds}</div></div></button>`);
          c.addEventListener('click', () => done('pick', id));
          cards.appendChild(c);
        }
        break;
      }
      case 'path': {
        m = el(`<div class="modal"><h2>${t('choosePath')}</h2><div class="sub">${L('Gebiet', 'Region')} ${s.stage + 1}</div><div class="paths"></div></div>`);
        const box = m.querySelector('.paths');
        P.options.forEach((o, i) => {
          const B = BIOMES[o.biome], pm = PATH_MODS[o.mod];
          const c = el(`<button class="path"><canvas width="600" height="260"></canvas><div class="pb"><div class="pn">${tr(B.name)}</div><div class="ps">${tr(B.sub)}</div><div class="pm">${tr(pm.name)}</div><div class="small muted">${tr(pm.desc)}</div></div></button>`);
          paintBiome(c.querySelector('canvas'), o.biome, i);
          c.addEventListener('click', () => { g.audio.sfx('riftEnter'); done('pick', i); });
          box.appendChild(c);
        });
        break;
      }
    }
    if (m) {
      this.modalEl = m;
      (this.el || this.root).appendChild(m);
      g.audio.sfx('uiOpen');
      m.querySelector('.card, .path, .btn')?.focus?.({ preventScroll: true });
    }
  }
}

const SHOP = {
  heal: { icon: 'heal', col: '#8ee59a', name: { de: 'Warme Glut', en: 'Warm Ember' }, desc: { de: '+50% Flamme', en: '+50% flame' } },
  upgrade: { icon: 'upgrade', col: '#ffe08a', name: { de: 'Funkenstoß', en: 'Spark Surge' }, desc: { de: 'Zufällige Verbesserung', en: 'Random upgrade' } },
  relic: { icon: 'relic', col: '#ffb347', name: { de: 'Verhülltes Relikt', en: 'Veiled Relic' }, desc: { de: 'Wähle ein Relikt', en: 'Choose a relic' } },
  reroll: { icon: 'reroll', col: '#8fd8ff', name: { de: 'Würfelknochen', en: 'Knucklebones' }, desc: { de: '+2 Neuwürfe', en: '+2 rerolls' } },
  banish: { icon: 'banish', col: '#ff6a7a', name: { de: 'Bannsalz', en: 'Banishing Salt' }, desc: { de: '+1 Verbannung', en: '+1 banish' } },
};

function bannerText(key, s) {
  const M = {
    warden: [L('Der Wächter erwacht', 'The Warden awakens'), L('Mitternacht ist gekommen', 'Midnight has come')],
    midnight: [L('Alle Schalen brennen', 'All braziers burn'), L('Überlebe bis Mitternacht', 'Survive until midnight')],
    impatient: [L('Die Nacht wird ungeduldig', 'The night grows impatient'), L('Der Wächter kommt zu dir', 'The Warden comes to you')],
    ring: [L('Sie umzingeln dich', 'They surround you'), ''],
    golden: [L('Ein Goldschatten!', 'A golden shade!'), L('Fang ihn, bevor er verschwindet', 'Catch it before it vanishes')],
    surge: [L('Finsterflut', 'Dark Surge'), L('Halte stand', 'Hold your ground')],
    surgeEnd: [L('Die Flut weicht', 'The surge recedes'), L('Eine Truhe erscheint', 'A chest appears')],
    starfall: [L('Sternfall', 'Starfall'), L('Sammle die Splitter', 'Gather the shards')],
    starsAll: [L('Alle Sterne gesammelt', 'All stars gathered'), L('Deine Flamme wächst', 'Your flame grows')],
    cage: [L('Eine gefangene Laterne', 'A caged lantern'), L('Besiege die Wächter', 'Defeat the guards')],
  };
  return M[key];
}

export function resultText(o) {
  if (!o) return '';
  if (o.type === 'evo') return tr(GLYPHS[o.id].evoName);
  if (o.type === 'glyph' || o.type === 'newGlyph') return `${tr(GLYPHS[o.id].name)} ${o.lv || ''}`;
  if (o.type === 'sigil' || o.type === 'newSigil') return `${tr(SIGILS[o.id].name)} ${o.lv || ''}`;
  if (o.type === 'heal') return L('Heilung', 'Healing');
  return '';
}

export function optionCard(s, o, display = false) {
  const tag = (o.type === 'glyph' || o.type === 'newGlyph' || o.type === 'evo') ? GLYPHS[o.id].tag : null;
  const col = tag ? TAGS[tag].color : '#e8b766';
  let kind = '', nm = '', ds = '', icon = '', pips = '';
  if (o.type === 'evo') {
    const G = GLYPHS[o.id];
    kind = L('Evolution', 'Evolution'); nm = tr(G.evoName); ds = tr(G.evoDesc); icon = glyphIcon(o.id, true);
    return `<button class="card evo"><img class="big" src="${icon}" alt=""><div class="body"><div class="kind">${kind}</div><div class="nm">${esc(nm)}</div><div class="ds">${esc(ds)}</div></div></button>`;
  }
  if (o.type === 'glyph' || o.type === 'newGlyph') {
    const G = GLYPHS[o.id];
    const lv = o.lv || 1;
    kind = o.type === 'newGlyph' ? t('newGlyph') : `${L('Glyphe', 'Glyph')} · ${tr(TAGS[G.tag].name)}`;
    nm = tr(G.name); ds = lv === 1 ? tr(G.desc) : tr(G.up[lv - 2]); icon = glyphIcon(o.id);
    pips = Array.from({ length: GLYPH_MAX_LV }, (_, i) => `<span class="${i < lv - 1 ? 'on' : i === lv - 1 ? 'new' : ''}"></span>`).join('');
    // resonance hint
    const owned = s.p.glyphs.filter((g) => GLYPHS[g.id].tag === G.tag && g.id !== o.id).length;
    if (o.type === 'newGlyph' && owned >= 1) ds += ` <br><span style="color:${col}">✦ ${tr(TAGS[G.tag].res)}</span>`;
    const evoS = SIGILS[G.evoWith];
    if (o.type === 'newGlyph' || lv >= 5) ds += `<br><span class="muted small">${L('Evolution mit', 'Evolves with')} ${tr(evoS.name)}</span>`;
  } else if (o.type === 'sigil' || o.type === 'newSigil') {
    const SG = SIGILS[o.id];
    const lv = o.lv || 1;
    kind = o.type === 'newSigil' ? t('newSigil') : L('Siegel', 'Sigil');
    nm = tr(SG.name); ds = tr(SG.desc); icon = sigilIcon(o.id);
    pips = Array.from({ length: SG.max }, (_, i) => `<span class="${i < lv - 1 ? 'on' : i === lv - 1 ? 'new' : ''}"></span>`).join('');
    const evolves = Object.entries(GLYPHS).filter(([, g]) => g.evoWith === o.id).map(([id, g]) => tr(g.name));
    if (evolves.length) ds += `<br><span class="muted small">${L('Entwickelt', 'Evolves')} ${evolves.join(', ')}</span>`;
  } else if (o.type === 'heal') { kind = ''; nm = L('Wärme', 'Warmth'); ds = L('Heilt 30% Flamme', 'Heals 30% flame'); icon = uiIcon('heal', '#8ee59a', 112); }
  else if (o.type === 'glimmer') { kind = ''; nm = t('glimmer'); ds = '+20'; icon = uiIcon('glimmer', '#ffd34d', 112); }
  return `<${display ? 'div' : 'button'} class="card" style="--cc:${col}"><img class="big" src="${icon}" alt=""><div class="body"><div class="kind">${kind}</div><div class="nm">${esc(nm)}</div><div class="ds">${ds}</div>${pips ? `<div class="pips">${pips}</div>` : ''}</div></${display ? 'div' : 'button'}>`;
}

const terrainPreview = new Terrain();
export function paintBiome(cv, biome, seed = 0) {
  const g = cv.getContext('2d');
  const B = BIOMES[biome];
  terrainPreview.reset(biome, B, 77 + seed, 1);
  terrainPreview.key = '';
  for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) {
    const ch = terrainPreview.generate(i + seed * 3, j);
    g.drawImage(ch.c, i * 200, j * 200 - 40, 200, 200);
    g.globalCompositeOperation = 'lighter';
    for (const l of ch.lights) { const x = i * 200 + (l.x - (i + seed * 3) * 256) * 200 / 256, y = j * 200 - 40 + (l.y - j * 256) * 200 / 256; g.globalAlpha = 0.6; g.drawImage(glowSprite(l.col), x - 40, y - 40, 80, 80); }
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  }
  const gr = g.createRadialGradient(300, 130, 40, 300, 130, 330);
  gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(5,3,10,0.85)');
  g.fillStyle = gr; g.fillRect(0, 0, 600, 260);
  g.globalCompositeOperation = 'lighter';
  g.globalAlpha = 0.5; g.drawImage(glowSprite(B.accent), 200, 30, 200, 200);
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
}
