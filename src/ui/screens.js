import { T } from '../core/i18n.js';
import { L, el, $, $$, esc, glyphIcon, sigilIcon, relicIcon, uiIcon, SVG, haptic } from './dom.js';
import { tr, t, setLang, getLang } from '../core/i18n.js';
import { GLYPHS, SIGILS, TAGS } from '../data/glyphs.js';
import { RELICS } from '../data/relics.js';
import { BIOMES } from '../data/biomes.js';
import { BOSSES } from '../data/bosses.js';
import { ENEMIES } from '../data/enemies.js';
import { LANTERNS, LANTERN_ORDER } from '../data/lanterns.js';
import { TALENTS, CONSTELLATIONS, talentCost } from '../data/talents.js';
import { ACHIEVEMENTS } from '../data/achievements.js';
import { LORE } from '../data/lore.js';
import { fmtTime, TAU } from '../core/math.js';
import { canBuyTalent, buyTalent, refundTalents } from '../save/meta.js';
import { exportProfile, importProfile, defaultProfile, GAME_VERSION } from '../save/profile.js';
import { SLOTS, slotSummary, loadSlot, saveSlot, deleteSlot } from '../save/storage.js';
import { dailySeed } from '../sim/state.js';
import { drawPlayer, drawPlayerEmissive, drawBoss, drawBossEmissive } from '../render/actors.js';
import { enemySprite, enemyPalette, glowSprite, EYES, EYE_COL } from '../render/sprites.js';
import { domCanvas } from '../render/canvas.js';
import { gloomMods } from '../sim/stats.js';

const GLOOM_DESC = [
  T('Keine Düsternis', 'No gloom'),
  T('Schatten +15% Leben', 'Shades +15% health'), T('Schatten schneller', 'Shades faster'), T('Mehr Eliten', 'More elites'),
  T('Weniger Rast-Heilung', 'Less rest healing'), T('Schatten härter & stärker', 'Shades tougher & stronger'), T('Wächter +25% Leben', 'Wardens +25% health'),
  T('Mehr Schatten', 'More shades'), T('Schnellere Geschosse', 'Faster projectiles'), T('Weniger Licht, mehr Schaden', 'Less light, more damage'), T('Keine Wiederbelebung', 'No revives'),
];

function header(game, title, extra = '') {
  return `<div class="topbar"><button class="icon-btn back" aria-label="${t('back')}">${SVG.back}</button><h2>${title}</h2>${extra}</div>`;
}
function bindBack(game, node, to = 'title') {
  node.querySelector('.back')?.addEventListener('click', () => { game.audio.sfx('ui'); game.show(to); });
}
function dustChip(p) { return `<span class="chip"><img src="${uiIcon('dust', '#d8c9ff')}" alt=""> ${p.dust}</span>`; }

// ---------- portraits ----------
export function lanternPortrait(id, w = 200, h = 160, t = 0) {
  const c = domCanvas(w, h), g = c.getContext('2d');
  const s = { lantern: id, p: { x: 0, y: 0, fx: 1, fy: 0, vx: 0, hp: 1, hurtT: 0 }, S: { maxHp: 1 } };
  g.translate(w / 2 - 6, h / 2 + 18); g.scale(2.4, 2.4);
  g.globalCompositeOperation = 'lighter';
  g.globalAlpha = 0.5; g.drawImage(glowSprite(LANTERNS[id].col), -60, -70, 120, 120); g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';
  drawPlayer(g, s, t, false);
  g.globalCompositeOperation = 'lighter';
  drawPlayerEmissive(g, s, t);
  return c;
}
export function enemyPortrait(type, biome = 'moor', size = 104) {
  const c = domCanvas(size, size), g = c.getContext('2d');
  if (type.startsWith('boss:')) {
    const id = type.slice(5);
    const e = { x: size / 2, y: size / 2 + 4, r: size * 0.26, bossId: id };
    drawBoss(g, e, 1, false);
    g.globalCompositeOperation = 'lighter'; drawBossEmissive(g, e, 1);
    return c;
  }
  const B = BIOMES[biome];
  const sp = enemySprite(type, 2, enemyPalette(biome, B), false);
  const R = size * 0.28, sc = R / sp.R, sz = sp.size * sc;
  g.drawImage(sp.c, size / 2 - sz / 2, size / 2 - sz / 2 + 4, sz, sz);
  g.globalCompositeOperation = 'lighter';
  for (const [ex, ey] of EYES[type] || EYES.shade) g.drawImage(glowSprite(EYE_COL[type] || '#ffe3a0'), size / 2 + ex * R - 6, size / 2 + 4 + ey * R - 6, 12, 12);
  return c;
}

// =================== BOOT ===================
export function bootScreen(game) {
  const n = el(`<div class="screen"><div class="logo"><div class="name">EMBERWAKE</div><div class="sub">${L('Die letzte Laterne', 'The Last Lantern')}</div></div><div class="tap">${t('tapToBegin')}</div></div>`);
  let done = false;
  const go = () => { if (done || game.screen !== n) return; done = true; n._cleanup(); game.audio.unlock(); game.audio.sfx('uiConfirm'); game.show('title'); };
  const key = (e) => { if (e.key === 'Enter' || e.key === ' ') go(); };
  n.addEventListener('pointerup', go, { once: true });
  window.addEventListener('keydown', key);
  // the listener must not outlive the boot screen: before, Enter/Space later in a run jumped back to the title
  n._cleanup = () => window.removeEventListener('keydown', key);
  return n;
}

// =================== TITLE ===================
export function titleScreen(game) {
  const p = game.profile;
  const daily = dailySeed();
  const dailyBest = p.daily[daily.key];
  const n = el(`<div class="screen">
    <div class="logo" style="margin-top:6vh"><div class="name">EMBERWAKE</div><div class="sub">${L('Die letzte Laterne', 'The Last Lantern')}</div></div>
    <div class="menu">
      ${p.suspended ? `<button class="btn primary" data-a="continue">${t('continueRun')}</button>` : ''}
      <button class="btn ${p.suspended ? '' : 'primary'}" data-a="new">${t('newRun')}</button>
      <button class="btn" data-a="daily">${t('daily')}${dailyBest ? ` · ${dailyBest}` : ''}</button>
      <button class="btn" data-a="constellation">${t('constellation')}</button>
      <button class="btn" data-a="codex">${t('codex')}</button>
      <button class="btn ghost" data-a="settings">${t('settings')}</button>
    </div>
    <div class="title-footer"><span>${esc(p.name)} · ${dustChip(p)}</span><span>v${GAME_VERSION}${game.dev ? ' · DEV' : ''}${p.testSave ? ' · <b class="testbadge">TESTSPIELSTAND</b>' : ''}</span></div>
  </div>`);
  n.addEventListener('click', (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (!a) return;
    game.audio.sfx('ui'); haptic(8);
    if (a === 'continue') game.resumeRun();
    else if (a === 'new') game.show('select');
    else if (a === 'daily') game.startDaily();
    else game.show(a);
  });
  $$('.btn', n).forEach((b) => b.addEventListener('pointerenter', () => game.audio.sfx('uiHover')));
  return n;
}

// =================== LANTERN SELECT ===================
export function selectScreen(game) {
  const p = game.profile;
  let sel = p.unlocks.lanterns.includes(p.last.lantern) ? p.last.lantern : 'wisp';
  let gloom = Math.min(p.last.gloom || 0, p.unlocks.gloom);
  const n = el(`<div class="screen scrim">${header(game, t('lanterns'), dustChip(p))}
    <div class="content"><div class="lanterns"></div><div class="detail panel"></div><div class="start-row"><button class="btn primary go">${t('start')}</button></div></div></div>`);
  bindBack(game, n);
  const grid = n.querySelector('.lanterns');
  for (const id of LANTERN_ORDER) {
    const L0 = LANTERNS[id];
    const unlocked = p.unlocks.lanterns.includes(id);
    const c = el(`<button class="lcard ${unlocked ? '' : 'locked'}" data-id="${id}">${unlocked ? '' : `<span class="lock">${t('locked')}</span>`}<div class="nm">${unlocked ? tr(L0.name) : '???'}</div></button>`);
    c.insertBefore(lanternPortrait(id, 200, 150, 0.4), c.querySelector('.nm'));
    c.addEventListener('click', () => { sel = id; game.audio.sfx('ui'); render(); });
    grid.appendChild(c);
  }
  const detail = n.querySelector('.detail');
  const render = () => {
    $$('.lcard', grid).forEach((c) => c.classList.toggle('sel', c.dataset.id === sel));
    const L0 = LANTERNS[sel];
    const unlocked = p.unlocks.lanterns.includes(sel);
    const gl = L0.glyph === 'random2' ? null : GLYPHS[L0.glyph];
    detail.innerHTML = `<div class="desc"><h3>${unlocked ? tr(L0.name) : '???'}</h3><p>${unlocked ? tr(L0.desc) : `<span class="muted">${t('locked')}: ${tr(L0.unlock.text)}</span>`}</p>
      ${unlocked ? `<div style="display:flex;gap:10px;align-items:center">${gl ? `<img src="${glyphIcon(L0.glyph, false, 72)}" style="width:40px" alt=""><div><b>${tr(gl.name)}</b><div class="small muted">${tr(gl.desc)}</div></div>` : `<span class="muted">${L('Zwei zufällige Glyphen', 'Two random glyphs')}</span>`}</div>` : ''}</div>
      <div><h3>${t('gloom')}</h3><div class="gloom">${Array.from({ length: 11 }, (_, i) => `<button data-g="${i}" class="${i === gloom ? 'on' : ''}" ${i > p.unlocks.gloom ? 'disabled' : ''}>${i}</button>`).join('')}</div>
      <div class="small muted" style="margin-top:6px">${tr(GLOOM_DESC[gloom])}${gloom ? ` · ${L('Sternstaub', 'Stardust')} ×${gloomMods(gloom).dust.toFixed(2)}` : ''}</div>
      ${p.unlocks.gloom === 0 ? `<div class="small muted">${L('Besiege die Hohle Sonne, um Düsternis freizuschalten.', 'Defeat the Hollow Sun to unlock Gloom.')}</div>` : ''}</div>`;
    $$('.gloom button', detail).forEach((b) => b.addEventListener('click', () => { gloom = +b.dataset.g; game.audio.sfx('ui'); render(); }));
    n.querySelector('.go').disabled = !unlocked;
  };
  render();
  n.querySelector('.go').addEventListener('click', () => { game.audio.sfx('uiConfirm'); game.startRun({ lantern: sel, gloom }); });
  return n;
}

// =================== CONSTELLATION ===================
export function constellationScreen(game) {
  const p = game.profile;
  const n = el(`<div class="screen scrim">${header(game, t('constellation'), `<span class="dustc">${dustChip(p)}</span><button class="icon-btn refund" aria-label="${L('Zurücksetzen', 'Reset')}" title="${L('Sterne zurücksetzen', 'Reset stars')}"><img src="${uiIcon('reroll')}" alt=""></button>`)}<div class="starmap"><canvas></canvas></div></div>`);
  bindBack(game, n);
  const cv = n.querySelector('canvas');
  let sel = null, raf = 0, W = 0, H = 0, scale = 1, ox = 0, oy = 0, U = 1;
  const stars = Array.from({ length: 220 }, () => [Math.random(), Math.random(), Math.random() * 1.6 + 0.3, Math.random() * 6]);
  const resize = () => {
    const r = cv.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1);
    W = cv.width = r.width * d; H = cv.height = r.height * d;
    scale = Math.min(W / 820, H / 1000); ox = W / 2 - 500 * scale; oy = H / 2 - 500 * scale - (sel ? 40 * d : 0);
    U = Math.max(scale * 1.6, 0.95 * d);
  };
  const pos = (tl) => [ox + tl.x * scale, oy + tl.y * scale];
  const draw = (time) => {
    const g = cv.getContext('2d');
    g.clearRect(0, 0, W, H);
    for (const [x, y, s, ph] of stars) { g.globalAlpha = 0.3 + 0.35 * Math.sin(time / 900 + ph); g.fillStyle = '#e8e0ff'; g.fillRect(x * W, y * H, s, s); }
    g.globalAlpha = 1;
    // edges
    for (const id in TALENTS) {
      const tl = TALENTS[id];
      for (const r of tl.req) {
        const a = pos(TALENTS[r]), b = pos(tl);
        const on = (p.talents[r] | 0) > 0 && (p.talents[id] | 0) > 0;
        g.strokeStyle = on ? (CONSTELLATIONS[tl.c]?.col || '#ffe08a') : 'rgba(200,190,230,0.18)';
        g.lineWidth = (on ? 2.5 : 1.2) * U; g.globalAlpha = on ? 0.85 : 1;
        g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
      }
    }
    g.globalAlpha = 1;
    for (const id in TALENTS) {
      const tl = TALENTS[id];
      const [x, y] = pos(tl);
      const rank = p.talents[id] | 0;
      const col = CONSTELLATIONS[tl.c]?.col || '#ffe08a';
      const can = canBuyTalent(p, id);
      const avail = tl.req.length === 0 || tl.req.some((r) => (p.talents[r] | 0) > 0);
      const R = (tl.max === 1 ? 22 : 17) * U;
      if (rank > 0 || can.ok) {
        g.globalCompositeOperation = 'lighter';
        g.globalAlpha = rank > 0 ? 0.8 : 0.35 + 0.2 * Math.sin(time / 300);
        g.drawImage(glowSprite(col), x - R * 2.6, y - R * 2.6, R * 5.2, R * 5.2);
        g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
      }
      g.fillStyle = rank > 0 ? '#1c1630' : '#0d0a16';
      g.beginPath(); g.arc(x, y, R, 0, TAU); g.fill();
      g.strokeStyle = avail ? col : 'rgba(200,190,230,0.25)'; g.lineWidth = 2 * U * 0.9;
      g.stroke();
      if (tl.max > 1) {
        g.strokeStyle = col; g.lineWidth = 4 * U * 0.9;
        g.beginPath(); g.arc(x, y, R + 5 * U * 0.9, -Math.PI / 2, -Math.PI / 2 + (rank / tl.max) * TAU); g.stroke();
      }
      g.fillStyle = rank > 0 ? '#fff4dc' : avail ? col : 'rgba(200,190,230,0.35)';
      g.font = `700 ${Math.round(13 * U)}px Cinzel, serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(tl.max > 1 ? `${rank}/${tl.max}` : rank ? '★' : '✧', x, y + 1);
      if (sel === id) { g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.arc(x, y, R + 12 * U * 0.9, 0, TAU); g.stroke(); }
    }
    // constellation labels
    g.font = `600 ${Math.round(12 * U * 1.1)}px Cinzel, serif`;
    for (const [c, x, y] of [['kiln', 230, 70], ['bulwark', 230, 950], ['moth', 770, 70], ['coin', 770, 950]]) {
      g.fillStyle = CONSTELLATIONS[c].col; g.globalAlpha = 0.7;
      g.fillText(tr(CONSTELLATIONS[c].name).toUpperCase(), ox + x * scale, oy + y * scale);
    }
    g.globalAlpha = 1;
    raf = requestAnimationFrame(draw);
  };
  const info = (id) => {
    n.querySelector('.tinfo')?.remove();
    sel = id;
    resize();
    if (!id) return;
    const tl = TALENTS[id], rank = p.talents[id] | 0, c = canBuyTalent(p, id);
    const cost = rank < tl.max ? talentCost(id, rank) : null;
    const box = el(`<div class="tinfo panel"><div class="tx"><div class="tn">${tr(tl.name)} <span class="muted small">${rank}/${tl.max}</span></div><div class="td">${tr(tl.desc)}</div>
      ${c.reason === 'req' ? `<div class="small" style="color:var(--danger)">${L('Benötigt einen verbundenen Stern', 'Requires a connected star')}</div>` : ''}</div>
      ${cost !== null ? `<button class="btn small ${c.ok ? 'primary' : ''}" ${c.ok ? '' : 'disabled'}><img class="ico" src="${uiIcon('dust', '#d8c9ff')}" alt="">${cost}</button>` : `<span class="chip">MAX</span>`}</div>`);
    box.querySelector('.btn')?.addEventListener('click', () => {
      if (buyTalent(p, id)) { game.saveProfile(); game.audio.sfx('relic'); haptic(20); n.querySelector('.dustc').innerHTML = dustChip(p); info(id); }
    });
    n.appendChild(box);
  };
  cv.addEventListener('pointerdown', (e) => {
    const r = cv.getBoundingClientRect(), d = cv.width / r.width;
    const x = (e.clientX - r.left) * d, y = (e.clientY - r.top) * d;
    let best = null, bd = (Math.max(40 * U, 26 * d)) ** 2;
    for (const id in TALENTS) { const [px, py] = pos(TALENTS[id]); const dd = (px - x) ** 2 + (py - y) ** 2; if (dd < bd) { bd = dd; best = id; } }
    game.audio.sfx('ui');
    info(best);
  });
  n.querySelector('.refund').addEventListener('click', () => {
    if (!confirm(L('Alle Sterne zurücksetzen und Sternstaub erstatten?', 'Reset all stars and refund stardust?'))) return;
    refundTalents(p); game.saveProfile(); n.querySelector('.dustc').innerHTML = dustChip(p); info(null);
  });
  requestAnimationFrame(() => { resize(); raf = requestAnimationFrame(draw); });
  const onR = () => resize();
  window.addEventListener('resize', onR);
  n._cleanup = () => { cancelAnimationFrame(raf); window.removeEventListener('resize', onR); };
  return n;
}

// =================== CODEX ===================
export function codexScreen(game) {
  const p = game.profile;
  const tabs = [['bestiary', L('Bestiarium', 'Bestiary')], ['glyphs', L('Glyphen', 'Glyphs')], ['relics', L('Relikte', 'Relics')], ['lore', L('Erinnerungen', 'Memories')], ['ach', L('Erfolge', 'Achievements')], ['stats', L('Statistik', 'Statistics')]];
  let tab = 'bestiary';
  const n = el(`<div class="screen scrim">${header(game, t('codex'))}<div class="tabs">${tabs.map(([id, nm]) => `<button class="tab" data-t="${id}">${nm}</button>`).join('')}</div><div class="content"></div></div>`);
  bindBack(game, n);
  const content = n.querySelector('.content');
  const render = () => {
    $$('.tab', n).forEach((b) => b.classList.toggle('on', b.dataset.t === tab));
    content.innerHTML = '';
    if (tab === 'bestiary') {
      const list = el('<div class="list"></div>');
      const biomeOf = { spitter: 'archive', circler: 'clock', snuffer: 'archive', splitter: 'grove' };
      for (const id of Object.keys(ENEMIES)) {
        const k = p.codex.enemies[id] || 0;
        const e = el(`<div class="entry ${k ? '' : 'unknown'}"><div><div class="en">${k ? tr(ENEMIES[id].name) : '???'}</div><div class="ed">${k ? `${tr(ENEMIES[id].lore)}<br><span class="small">${L('Vertrieben', 'Banished')}: ${k}</span>` : L('Noch nicht begegnet', 'Not yet encountered')}</div></div></div>`);
        e.prepend(k ? enemyPortrait(id, biomeOf[id] || 'moor', 104) : domCanvas(104, 104));
        list.appendChild(e);
      }
      for (const id of Object.keys(BOSSES)) {
        const k = p.codex.enemies['boss:' + id] || 0;
        const e = el(`<div class="entry ${k ? '' : 'unknown'}"><div><div class="en">${k ? tr(BOSSES[id].name) : '???'}</div><div class="ed">${tr(BOSSES[id].title)}${k ? `<br><span class="small">${L('Besiegt', 'Defeated')}: ${k}</span>` : ''}</div></div></div>`);
        e.prepend(k ? enemyPortrait('boss:' + id, 'moor', 104) : domCanvas(104, 104));
        list.appendChild(e);
      }
      content.appendChild(list);
    } else if (tab === 'glyphs') {
      let h = '<div class="list">';
      for (const id in GLYPHS) {
        const G = GLYPHS[id], known = p.codex.glyphs.includes(id), evo = !!p.stats.evolutions[id];
        h += `<div class="entry ${known ? '' : 'unknown'}"><img src="${glyphIcon(id, false, 104, !known)}" alt=""><div><div class="en">${known ? tr(G.name) : '???'} <span class="small" style="color:${TAGS[G.tag].color}">${tr(TAGS[G.tag].name)}</span></div><div class="ed">${known ? tr(G.desc) : ''}</div></div></div>`;
        h += `<div class="entry ${evo ? '' : 'unknown'}"><img src="${glyphIcon(id, true, 104, !evo)}" alt=""><div><div class="en">${evo ? tr(G.evoName) : '???'}</div><div class="ed">${evo ? tr(G.evoDesc) : (known ? `${tr(G.name)} + ${tr(SIGILS[G.evoWith].name)}` : '')}</div></div></div>`;
      }
      for (const id in SIGILS) h += `<div class="entry"><img src="${sigilIcon(id, 104)}" alt=""><div><div class="en">${tr(SIGILS[id].name)}</div><div class="ed">${tr(SIGILS[id].desc)}</div></div></div>`;
      h += '</div><h3 style="margin:16px 0 8px">' + L('Resonanzen', 'Resonances') + '</h3><div class="list">';
      for (const tg in TAGS) h += `<div class="entry"><div style="width:14px;height:52px;border-radius:7px;background:${TAGS[tg].color};box-shadow:0 0 12px ${TAGS[tg].color}"></div><div><div class="en">${tr(TAGS[tg].name)}</div><div class="ed">${tr(TAGS[tg].res)}</div></div></div>`;
      content.innerHTML = h + '</div>';
    } else if (tab === 'relics') {
      let h = `<p class="muted small">${p.codex.relics.length} / ${Object.keys(RELICS).length}</p><div class="list">`;
      for (const id in RELICS) {
        const known = p.codex.relics.includes(id), r = RELICS[id];
        h += `<div class="entry ${known ? '' : 'unknown'}"><img src="${relicIcon(id, 104, !known)}" alt=""><div><div class="en">${known ? tr(r.name) : '???'}</div><div class="ed">${known ? tr(r.desc) : r.secret ? L('Ein Geheimnis…', 'A secret…') : ''}</div></div></div>`;
      }
      content.innerHTML = h + '</div>';
    } else if (tab === 'lore') {
      let h = `<p class="muted small">${p.codex.lore.length} / ${LORE.length} · ${L('Erinnerungen findest du beim Entzünden von Feuerschalen – und an verborgenen Orten.', 'Memories are found when lighting braziers – and in hidden places.')}</p>`;
      LORE.forEach((txt, i) => { h += p.codex.lore.includes(i) ? `<div class="lore">${tr(txt)}</div>` : `<div class="lore muted" style="font-style:normal;opacity:.4">${L('Eine vergessene Erinnerung', 'A forgotten memory')} · ${i + 1}</div>`; });
      content.innerHTML = h;
    } else if (tab === 'ach') {
      let h = `<p class="muted small">${Object.keys(p.achievements).length} / ${ACHIEVEMENTS.length}</p><div class="list">`;
      for (const a of ACHIEVEMENTS) {
        const got = p.achievements[a.id];
        h += `<div class="entry ${got ? '' : 'unknown'}"><img src="${uiIcon(got ? 'star' : 'relic', got ? '#ffe08a' : '#6c6480', 104)}" alt=""><div><div class="en">${tr(a.name)}</div><div class="ed">${tr(a.desc)} · <span style="color:#d8c9ff">+${a.reward} ✦</span></div></div></div>`;
      }
      content.innerHTML = h + '</div>';
    } else if (tab === 'stats') {
      const st = p.stats;
      const rows = [[L('Reisen', 'Journeys'), st.runs], [L('Siege', 'Victories'), st.wins], [L('Vertriebene Schatten', 'Shades banished'), st.kills], [L('Gesammelte Glut', 'Embers collected'), st.embers],
        [L('Weitestes Gebiet', 'Furthest region'), st.maxStage], [L('Höchste Stufe', 'Highest level'), st.maxLevel], [L('Höchste Düsternis besiegt', 'Highest gloom won'), st.maxGloomWon < 0 ? '–' : st.maxGloomWon],
        [L('Schnellster Sieg', 'Fastest victory'), st.bestWinTime ? fmtTime(st.bestWinTime) : '–'], [L('Spielzeit', 'Play time'), fmtTime(st.playTime)], [L('Befreite Laternen', 'Lanterns freed'), st.rescues], [L('Goldschatten', 'Golden shades'), st.goldens]];
      let h = `<div class="stats-grid">${rows.map(([a, b]) => `<div class="stat"><b>${b}</b><span>${a}</span></div>`).join('')}</div><h3>${L('Letzte Reisen', 'Recent journeys')}</h3><div class="list" style="margin-top:8px">`;
      for (const r of p.history) h += `<div class="entry"><img src="${uiIcon(r.won ? 'sun' : 'flame', r.won ? '#ffe08a' : '#ff8a3d', 104)}" alt=""><div><div class="en">${tr(LANTERNS[r.lantern]?.name || '')} · ${r.won ? L('Sieg', 'Victory') : `${L('Gebiet', 'Region')} ${r.stage}`}</div><div class="ed">${fmtTime(r.time)} · ${L('Stufe', 'Lv')} ${r.level} · ${r.kills} ✦ · ${t('gloom')} ${r.gloom}${r.mode === 'daily' ? ' · Omen' : ''}</div></div></div>`;
      content.innerHTML = h + '</div>';
    }
  };
  $$('.tab', n).forEach((b) => b.addEventListener('click', () => { tab = b.dataset.t; game.audio.sfx('ui'); render(); }));
  render();
  return n;
}

// =================== SETTINGS ===================
export function settingsScreen(game, opts = {}) {
  const st = game.settings;
  const tabs = [['audio', L('Audio', 'Audio')], ['gfx', L('Grafik', 'Graphics')], ['ctrl', L('Steuerung', 'Controls')], ['game', L('Spiel', 'Game')], ['saves', t('saves')]];
  let tab = opts.tab || 'audio';
  let versionTaps = 0;
  const n = el(`<div class="screen scrim" style="z-index:6">${header(game, t('settings'))}<div class="tabs">${tabs.map(([id, nm]) => `<button class="tab" data-t="${id}">${nm}</button>`).join('')}</div><div class="content panel" style="padding:8px 16px"></div></div>`);
  n.querySelector('.back').addEventListener('click', () => { game.audio.sfx('ui'); opts.onClose ? opts.onClose() : game.show('title'); });
  const content = n.querySelector('.content');
  const slider = (key, label) => `<div class="setting"><label>${label}</label><input type="range" min="0" max="100" value="${Math.round(st[key] * 100)}" data-k="${key}" style="--v:${st[key] * 100}%"></div>`;
  const toggle = (key, label, hint = '') => `<div class="setting"><label>${label}${hint ? `<div class="hint">${hint}</div>` : ''}</label><button class="toggle ${st[key] ? 'on' : ''}" data-k="${key}" aria-pressed="${!!st[key]}"></button></div>`;
  const seg = (key, label, options) => `<div class="setting"><label>${label}</label><div class="seg">${options.map(([v, nm]) => `<button data-k="${key}" data-v="${v}" class="${String(st[key]) === String(v) ? 'on' : ''}">${nm}</button>`).join('')}</div></div>`;
  const render = () => {
    $$('.tab', n).forEach((b) => b.classList.toggle('on', b.dataset.t === tab));
    let h = '';
    if (tab === 'audio') h = slider('master', L('Gesamtlautstärke', 'Master volume')) + slider('music', L('Musik', 'Music')) + slider('sfx', L('Effekte', 'Effects')) + slider('ambient', L('Umgebung', 'Ambience'))
      + `<p class="small muted">${L('Hinweis für iPhone/iPad: Ist der Stummschalter aktiv, bleibt das Spiel stumm.', 'iPhone/iPad note: with the silent switch on, the game stays muted.')}</p>`;
    else if (tab === 'gfx') h = seg('quality', L('Grafikqualität', 'Graphics quality'), [['auto', 'Auto'], ['low', L('Niedrig', 'Low')], ['medium', L('Mittel', 'Medium')], ['high', L('Hoch', 'High')]])
      + seg('resScale', L('Auflösung', 'Resolution'), [[0.6, '60%'], [0.8, '80%'], [1, '100%']])
      + toggle('shake', L('Kamerawackeln', 'Screen shake')) + toggle('damageNumbers', L('Schadenszahlen', 'Damage numbers')) + toggle('grain', L('Filmkorn', 'Film grain')) + toggle('showFps', L('FPS anzeigen', 'Show FPS'));
    else if (tab === 'ctrl') h = seg('joystick', L('Joystick', 'Joystick'), [['floating', L('Schwebend', 'Floating')], ['fixed', L('Fest', 'Fixed')]]) + toggle('haptics', L('Vibration', 'Haptics'), L('Nur auf unterstützten Geräten', 'Supported devices only'))
      + `<div class="setting"><label>${L('Tastatur', 'Keyboard')}<div class="hint">WASD / ${L('Pfeiltasten', 'Arrows')} · ${L('Leertaste/Shift: Sprint', 'Space/Shift: dash')} · Esc: ${t('pause')}</div></label></div>
         <div class="setting"><label>${L('Touch', 'Touch')}<div class="hint">${L('Irgendwo ziehen zum Bewegen · Knopf rechts unten: Sprint', 'Drag anywhere to move · bottom-right button: dash')}</div></label></div>
         <div class="setting"><label>Gamepad<div class="hint">${L('Linker Stick · A/RB: Sprint · Start: Pause', 'Left stick · A/RB: dash · Start: pause')}</div></label></div>`;
    else if (tab === 'game') h = seg('lang', L('Sprache', 'Language'), [['de', 'Deutsch'], ['en', 'English']])
      + `<div class="setting"><label>${L('Version', 'Version')}<div class="hint">Emberwake v${GAME_VERSION}</div></label><button class="btn small ghost ver">v${GAME_VERSION}</button></div>
         <div class="setting"><label>${L('Entwicklermodus', 'Developer mode')}<div class="hint">${L('Eigene Testspielstände, getrennt von deinen echten.', 'Own test saves, separated from your real ones.')}</div></label><button class="btn small ${game.dev ? 'primary' : 'ghost'} devtoggle">${game.dev ? L('Verlassen', 'Leave') : L('Öffnen', 'Open')}</button></div>
         <p class="small muted">${L('Emberwake ist ein eigenständiges Spiel. Alle Grafiken, Klänge und Musik werden zur Laufzeit prozedural erzeugt.', 'Emberwake is an original game. All graphics, sounds and music are generated procedurally at runtime.')}</p>`;
    else if (tab === 'saves') {
      h = `<p class="small muted">${L('Fortschritt wird automatisch gespeichert. Laufende Reisen werden beim Verlassen der App gesichert.', 'Progress saves automatically. Journeys in progress are kept when you leave the app.')}${game.dev ? ' <b style="color:#9f9">DEV-' + L('Spielstände', 'saves') + '</b>' : ''}</p>`;
      for (let i = 0; i < SLOTS; i++) {
        const sm = slotSummary(i);
        const active = st.activeSlot === i;
        h += `<div class="slotcard ${active ? 'active' : ''}"><div class="sn">${sm ? esc(sm.name) : `Slot ${i + 1}`}<div class="small muted" style="font-family:Jost;font-weight:400">${sm ? `${sm.runs} ${L('Reisen', 'journeys')} · ${sm.wins} ${L('Siege', 'wins')} · ${sm.dust} ✦ · ${new Date(sm.updated).toLocaleDateString()}${sm.hasRun ? ' · ' + L('Reise läuft', 'journey in progress') : ''}` : L('Leer', 'Empty')}</div></div>
          ${active ? `<span class="chip">${L('Aktiv', 'Active')}</span>` : `<button class="btn small" data-slot="${i}">${sm ? L('Laden', 'Load') : L('Neu', 'New')}</button>`}
          ${sm ? `<button class="btn small ghost" data-del="${i}">${L('Löschen', 'Delete')}</button>` : ''}</div>`;
      }
      h += `<h3 style="margin:16px 0 8px">${L('Export / Import', 'Export / Import')}</h3>
        <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn small exp">${L('Als Datei exportieren', 'Export to file')}</button><button class="btn small copy">${L('Text kopieren', 'Copy text')}</button><button class="btn small imp">${L('Datei importieren', 'Import file')}</button></div>
        <textarea class="io" placeholder="${L('Spielstand-Text hier einfügen…', 'Paste save text here…')}" style="margin-top:8px"></textarea>
        <button class="btn small impt" style="margin-top:6px">${L('Text in aktiven Slot importieren', 'Import text into active slot')}</button><input type="file" accept=".json,application/json,text/plain" class="hidden filein">`;
    }
    content.innerHTML = h;
    bind();
  };
  const apply = () => { game.applySettings(); };
  const bind = () => {
    $$('input[type=range]', content).forEach((r) => r.addEventListener('input', () => { st[r.dataset.k] = r.value / 100; r.style.setProperty('--v', r.value + '%'); apply(); }));
    $$('.toggle', content).forEach((b) => b.addEventListener('click', () => { st[b.dataset.k] = !st[b.dataset.k]; game.audio.sfx('ui'); apply(); render(); }));
    $$('.seg button', content).forEach((b) => b.addEventListener('click', () => {
      const k = b.dataset.k; let v = b.dataset.v;
      if (k === 'resScale') v = +v;
      st[k] = v; game.audio.sfx('ui');
      if (k === 'lang') { setLang(v); apply(); game.show('settings', { ...opts, tab }); return; }
      apply(); render();
    }));
    content.querySelector('.ver')?.addEventListener('click', () => { if (++versionTaps >= 7) game.setDev(!game.dev); });
    content.querySelector('.devtoggle')?.addEventListener('click', () => game.setDev(!game.dev));
    $$('[data-slot]', content).forEach((b) => b.addEventListener('click', () => { game.switchSlot(+b.dataset.slot); render(); }));
    $$('[data-del]', content).forEach((b) => b.addEventListener('click', () => {
      const i = +b.dataset.del;
      if (!confirm(L('Diesen Spielstand endgültig löschen?', 'Delete this save permanently?'))) return;
      deleteSlot(i);
      if (i === st.activeSlot) game.switchSlot(i, true);
      render();
    }));
    content.querySelector('.exp')?.addEventListener('click', () => {
      const blob = new Blob([exportProfile(game.profile)], { type: 'application/json' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
      a.download = `emberwake-save-${new Date().toISOString().slice(0, 10)}.json`; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    });
    content.querySelector('.copy')?.addEventListener('click', async () => {
      const txt = exportProfile(game.profile);
      const ta = content.querySelector('.io'); ta.value = txt;
      try { await navigator.clipboard.writeText(txt); game.hud.toast(uiIcon('star'), L('Kopiert', 'Copied'), ''); } catch { ta.select(); }
    });
    const doImport = (txt) => {
      try {
        const prof = importProfile(txt);
        if (!confirm(L('Aktiven Spielstand überschreiben?', 'Overwrite the active save?'))) return;
        game.profile = prof; game.saveProfile(); game.hud.toast(uiIcon('star'), L('Import erfolgreich', 'Import successful'), prof.name); render();
      } catch (e) { alert(L('Ungültiger oder beschädigter Spielstand.', 'Invalid or damaged save.')); }
    };
    content.querySelector('.imp')?.addEventListener('click', () => content.querySelector('.filein').click());
    content.querySelector('.filein')?.addEventListener('change', async (e) => { const f = e.target.files[0]; if (f) doImport(await f.text()); });
    content.querySelector('.impt')?.addEventListener('click', () => doImport(content.querySelector('.io').value));
  };
  $$('.tab', n).forEach((b) => b.addEventListener('click', () => { tab = b.dataset.t; game.audio.sfx('ui'); render(); }));
  render();
  return n;
}

// =================== PAUSE ===================
export function pauseScreen(game) {
  const s = game.run;
  const n = el(`<div class="modal" style="z-index:5"><h2>${t('pause')}</h2><div class="sub">${tr(BIOMES[s.biome].name)} · ${fmtTime(s.t)} · ${L('Stufe', 'Level')} ${s.p.level}</div>
    <div class="panel" style="padding:14px;width:min(560px,94vw);max-height:46vh;overflow:auto">
      <h3>${L('Glyphen & Siegel', 'Glyphs & Sigils')}</h3><div class="buildrow">${s.p.glyphs.map((g) => `<img title="${esc(tr(g.evo ? GLYPHS[g.id].evoName : GLYPHS[g.id].name))}" src="${glyphIcon(g.id, g.evo, 72)}" alt="">`).join('')}${s.p.sigils.map((x) => `<img src="${sigilIcon(x.id, 72)}" alt="">`).join('')}</div>
      <h3>${L('Relikte', 'Relics')}</h3><div class="list" style="margin-top:6px">${s.p.relics.map((id) => `<div class="entry"><img src="${relicIcon(id, 96)}" alt="" style="width:36px;height:36px"><div><div class="en">${tr(RELICS[id].name)}</div><div class="ed">${tr(RELICS[id].desc)}</div></div></div>`).join('') || `<span class="muted small">–</span>`}</div>
    </div>
    <div class="actions"><button class="btn primary" data-a="resume">${t('resume')}</button><button class="btn" data-a="settings">${t('settings')}</button><button class="btn danger" data-a="abandon">${t('abandon')}</button></div></div>`);
  n.addEventListener('click', (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (!a) return;
    game.audio.sfx('ui');
    if (a === 'resume') game.togglePause(false);
    else if (a === 'settings') game.openSettingsOverlay();
    else if (a === 'abandon' && confirm(L('Reise wirklich aufgeben? Du erhältst Sternstaub für deinen Fortschritt.', 'Really abandon? You keep stardust for your progress.'))) game.abandonRun();
  });
  return n;
}

// =================== RESULTS ===================
export function resultsScreen(game, sum) {
  const n = el(`<div class="screen scrim" style="justify-content:center"><div class="results panel">
    <h2>${sum.won ? t('victory') : t('defeat')}</h2>
    <div class="muted small" style="margin-top:4px">${tr(LANTERNS[sum.lantern].name)} · ${sum.mode === 'daily' ? t('daily') : sum.mode === 'endless' ? t('endless') : t('newRun')} · ${t('gloom')} ${sum.gloom}</div>
    ${game.run?.devTouched || game.profile.testSave ? `<div class="testbadge" style="margin-top:6px">${L('TESTSPIELSTAND – mit Entwicklerwerkzeugen verändert', 'TEST SAVE – modified with developer tools')}</div>` : ''}
    <div class="divider"></div>
    <div class="dustgain">+<span class="dn">0</span> ✦</div><div class="muted small">${t('starmotes')}</div>
    <div class="stats-grid">
      <div class="stat"><b>${sum.stage}</b><span>${L('Gebiet', 'Region')}</span></div>
      <div class="stat"><b>${fmtTime(sum.time)}</b><span>${L('Zeit', 'Time')}</span></div>
      <div class="stat"><b>${sum.level}</b><span>${L('Stufe', 'Level')}</span></div>
      <div class="stat"><b>${sum.kills}</b><span>${L('Schatten', 'Shades')}</span></div>
      <div class="stat"><b>${sum.score}</b><span>${L('Wertung', 'Score')}</span></div>
    </div>
    <div class="buildrow">${sum.glyphs.map((g) => `<img src="${glyphIcon(g.id, g.evo, 72)}" alt="">`).join('')}${sum.relics.map((r) => `<img src="${relicIcon(r, 72)}" alt="">`).join('')}</div>
    ${sum.newLanterns.length ? `<div class="divider"></div><h3>${L('Neue Laterne!', 'New lantern!')}</h3><div class="buildrow nl"></div>` : ''}
    ${sum.newAch.length ? `<div class="divider"></div><h3>${L('Erfolge', 'Achievements')}</h3>${sum.newAch.map((id) => { const a = ACHIEVEMENTS.find((x) => x.id === id); return `<div class="small"><b style="color:var(--gold2)">${tr(a.name)}</b> · ${tr(a.desc)} <span style="color:#d8c9ff">+${a.reward} ✦</span></div>`; }).join('')}` : ''}
    <div class="actions" style="margin-top:18px;display:flex;gap:10px;justify-content:center;flex-wrap:wrap">
      ${sum.won && sum.mode !== 'daily' && game.run && game.run.phase === 'victory' ? `<button class="btn" data-a="endless">${t('continueEndless')}</button>` : ''}
      <button class="btn primary" data-a="again">${t('tryAgain')}</button><button class="btn ghost" data-a="title">${t('returnToTitle')}</button>
    </div></div></div>`);
  const nl = n.querySelector('.nl');
  if (nl) for (const id of sum.newLanterns) { const c = lanternPortrait(id, 120, 100, 0.3); c.style.width = '90px'; nl.appendChild(c); }
  // count-up
  const dn = n.querySelector('.dn'); const t0 = performance.now();
  const tick = (now) => { const k = Math.min(1, (now - t0) / 1400); dn.textContent = Math.round(sum.dust * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
  n.addEventListener('click', (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (!a) return;
    game.audio.sfx('uiConfirm');
    if (a === 'again') game.show('select');
    else if (a === 'title') game.show('title');
    else if (a === 'endless') game.continueEndless();
  });
  return n;
}
