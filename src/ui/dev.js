// Developer panel. Only mounted in developer mode (?dev=1 or 7 taps on the version in settings).
// Uses its own save namespace ("emberwake.dev.*"), so nothing here touches regular saves.
import { el, esc } from './dom.js';
import { GLYPHS, SIGILS } from '../data/glyphs.js';
import { RELICS } from '../data/relics.js';
import { ENEMIES } from '../data/enemies.js';
import { BIOMES } from '../data/biomes.js';
import { LANTERN_ORDER } from '../data/lanterns.js';
import { TALENTS } from '../data/talents.js';
import { ACHIEVEMENTS } from '../data/achievements.js';
import { spawnEnemy, gainXp, heal, killEnemy, recompute, fx } from '../sim/combat.js';
import { applyLevelOption, applyRelic, openNextModal } from '../sim/choices.js';
import { spawnBoss } from '../sim/bosses.js';
import { setupStage, serializeRun } from '../sim/state.js';
import { openChest } from '../sim/director.js';
import { SLOTS, deleteSlot } from '../save/storage.js';

export class DevPanel {
  constructor(game, root) {
    this.game = game; this.root = root; this.open = false; this.perf = [];
    this.btn = el('<button class="devbtn">DEV</button>');
    this.badge = el('<div class="devbadge">DEVELOPER MODE · TEST SAVES</div>');
    this.btn.addEventListener('click', () => this.toggle());
    root.appendChild(this.btn); root.appendChild(this.badge);
    window.addEventListener('keydown', (e) => { if (e.key === '`' || e.key === 'F2') this.toggle(); });
  }
  destroy() { this.btn.remove(); this.badge.remove(); this.panel?.remove(); }
  toggle() { this.open = !this.open; this.open ? this.render() : (this.panel?.remove(), (this.panel = null)); }
  render() {
    this.panel?.remove();
    const g = this.game, s = g.run && g.mode === 'run' ? g.run : null;
    const opts = (o) => Object.keys(o).map((k) => `<option value="${k}">${k}</option>`).join('');
    const p = el(`<div class="devpanel">
      <div style="display:flex;justify-content:space-between;align-items:center"><b style="color:#9f9">EMBERWAKE DEV</b><button data-a="close">✕</button></div>
      <canvas class="perf" width="356" height="60"></canvas><div class="pinfo"></div>
      <h4>Profile (dev slot)</h4>
      <button data-a="dust">+1000 dust</button><button data-a="unlockAll">unlock all</button><button data-a="maxTalents">max talents</button><button data-a="codexAll">fill codex</button><button data-a="resetProfile">reset dev profile</button>
      <h4>Run ${s ? '' : '<span style="color:#f99">(no active run)</span>'}</h4>
      <div ${s ? '' : 'style="opacity:.4;pointer-events:none"'}>
        <button data-a="level">+1 level</button><button data-a="level5">+5 levels</button><button data-a="heal">heal</button><button data-a="god">god ${s?.p.god ? 'ON' : 'off'}</button><button data-a="glimmer">+200 glimmer</button>
        <button data-a="killAll">kill all</button><button data-a="braziers">go to brazier</button><button data-a="boss">spawn warden</button><button data-a="midnight">skip to midnight</button><button data-a="chest">open big chest</button><button data-a="die">die</button><button data-a="win">victory</button>
        <div style="margin-top:6px"><select class="gl">${opts(GLYPHS)}</select><button data-a="giveGlyph">glyph +1</button><button data-a="evolve">evolve</button></div>
        <div><select class="sg">${opts(SIGILS)}</select><button data-a="giveSigil">sigil +1</button></div>
        <div><select class="rl">${opts(RELICS)}</select><button data-a="giveRelic">relic</button><button data-a="relicChoice">relic choice</button></div>
        <div><select class="en">${opts(ENEMIES)}</select><button data-a="spawn">spawn ×10</button><button data-a="elite">spawn elite</button></div>
        <div><select class="bi">${opts(BIOMES)}</select><button data-a="jump">jump to stage</button></div>
        <div><select class="evk"><option>golden</option><option>surge</option><option>starfall</option></select><button data-a="event">trigger event</button></div>
        <div>time scale <select class="ts"><option>0.25</option><option>0.5</option><option selected>1</option><option>2</option><option>4</option></select></div>
        <div style="margin-top:6px"><button data-a="dump">dump run JSON</button><button data-a="suspend">force autosave</button></div>
      </div>
      <h4>Saves</h4><button data-a="wipe">wipe all dev saves</button><button data-a="leave">leave dev mode</button>
      <pre class="out hidden"></pre>
    </div>`);
    p.querySelector('.ts').value = String(g.timeScale);
    p.querySelector('.ts').addEventListener('change', (e) => { g.timeScale = +e.target.value; });
    p.addEventListener('click', (e) => {
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (!a) return;
      const sel = (c) => p.querySelector(c).value;
      const prof = g.profile;
      const out = (txt) => { const o = p.querySelector('.out'); o.classList.remove('hidden'); o.textContent = txt; };
      switch (a) {
        case 'close': this.toggle(); return;
        case 'dust': prof.dust += 1000; g.saveProfile(); break;
        case 'unlockAll': prof.unlocks.lanterns = [...LANTERN_ORDER]; prof.unlocks.gloom = 10; g.saveProfile(); break;
        case 'maxTalents': for (const id in TALENTS) prof.talents[id] = TALENTS[id].max; g.saveProfile(); break;
        case 'codexAll':
          for (const id in ENEMIES) prof.codex.enemies[id] = prof.codex.enemies[id] || 1;
          for (const b of ['stag', 'bell', 'thornmother', 'orrery', 'hollowsun']) prof.codex.enemies['boss:' + b] = 1;
          prof.codex.glyphs = Object.keys(GLYPHS); prof.codex.relics = Object.keys(RELICS); prof.codex.lore = [...Array(12).keys()];
          for (const id in GLYPHS) prof.stats.evolutions[id] = 1;
          for (const ac of ACHIEVEMENTS) prof.achievements[ac.id] = prof.achievements[ac.id] || Date.now();
          g.saveProfile(); break;
        case 'resetProfile': g.resetProfile(); break;
        case 'wipe': for (let i = 0; i < SLOTS; i++) deleteSlot(i); g.resetProfile(); break;
        case 'leave': g.setDev(false); return;
      }
      if (s) {
        switch (a) {
          case 'level': gainXp(s, s.p.xpNext - s.p.xp + 0.01); break;
          case 'level5': for (let i = 0; i < 5; i++) gainXp(s, s.p.xpNext - s.p.xp + 0.01); break;
          case 'heal': heal(s, 9999); break;
          case 'god': s.p.god = !s.p.god; break;
          case 'glimmer': s.p.glimmer += 200; break;
          case 'killAll': for (const en of s.en) if (!en.dead && !en.boss) killEnemy(s, en); break;
          case 'braziers': { const b = s.br.find((x) => !x.lit); if (b) { s.p.x = b.x + 20; s.p.y = b.y + 20; b.prog = Math.max(b.prog, 0.96); } break; }
          case 'boss': if (!s.boss) spawnBoss(s); break;
          case 'midnight': s.st = Math.max(s.st, 150 + Math.min(4, s.stage - 1) * 10); break;
          case 'chest': openChest(s, true); break;
          case 'die': s.p.god = false; s.p.inv = 0; s.revives = 0; s.p.hp = 0.01; import('../sim/combat.js').then((m) => m.hurtPlayer(s, 9999)); break;
          case 'win': s.phase = 'victory'; fx(s, { k: 'victory' }); break;
          case 'giveGlyph': {
            const id = sel('.gl'), gl = s.p.glyphs.find((x) => x.id === id);
            applyLevelOption(s, gl ? { type: 'glyph', id } : { type: 'newGlyph', id }); break;
          }
          case 'evolve': { const gl = s.p.glyphs.find((x) => x.id === sel('.gl')); if (gl) { applyLevelOption(s, { type: 'evo', id: gl.id }); } break; }
          case 'giveSigil': { const id = sel('.sg'), sg = s.p.sigils.find((x) => x.id === id); applyLevelOption(s, sg ? { type: 'sigil', id } : { type: 'newSigil', id }); break; }
          case 'giveRelic': applyRelic(s, sel('.rl')); break;
          case 'relicChoice': s.pendingRelics++; openNextModal(s); break;
          case 'spawn': for (let i = 0; i < 10; i++) { const an = i / 10 * 6.283; spawnEnemy(s, sel('.en'), s.p.x + Math.cos(an) * 300, s.p.y + Math.sin(an) * 300); } break;
          case 'elite': spawnEnemy(s, sel('.en'), s.p.x + 260, s.p.y, { elite: true }); break;
          case 'jump': setupStage(s, sel('.bi')); s.pause = null; recompute(s); fx(s, { k: 'stageStart', biome: s.biome, stage: s.stage }); g.onStageChange(); break;
          case 'event': s.sched.push({ t: s.st, kind: sel('.evk') }); break;
          case 'dump': out(serializeRun(s).slice(0, 20000)); return;
          case 'suspend': g.suspendRun(); out('saved ' + new Date().toLocaleTimeString()); return;
        }
        recompute(s);
      }
      this.render();
    });
    this.root.appendChild(p);
    this.panel = p;
  }
  // called every frame by the game
  frame(ms, fps) {
    this.perf.push(ms); if (this.perf.length > 178) this.perf.shift();
    if (!this.panel) return;
    const c = this.panel.querySelector('.perf'), g = c.getContext('2d');
    g.clearRect(0, 0, c.width, c.height);
    g.strokeStyle = '#264'; g.beginPath(); g.moveTo(0, 60 - 16.7 * 2); g.lineTo(356, 60 - 16.7 * 2); g.stroke();
    g.fillStyle = '#7f7';
    this.perf.forEach((v, i) => { const h = Math.min(60, v * 2); g.fillRect(i * 2, 60 - h, 2, h); });
    const s = this.game.run;
    this.panel.querySelector('.pinfo').textContent = `${fps.toFixed(0)} fps · frame ${ms.toFixed(1)} ms · q=${this.game.quality}` + (s ? ` · en ${s.en.length} pr ${s.pr.length} ep ${s.ep.length} pk ${s.pk.length} · t ${s.t.toFixed(0)} st ${s.st.toFixed(0)} · phase ${s.phase}` : '');
  }
}
