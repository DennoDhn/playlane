// Procedural vector icons rendered to data-URLs for the DOM UI.
import { TAU, rgba, mixHex } from '../core/math.js';
import { domCanvas } from './canvas.js';

const cache = new Map();

// Each symbol draws in a 100×100 box centred at (50,50) using the current stroke/fill style.
const SYM = {
  mote(g) { star(g, 50, 46, 5, 20, 8); g.fill(); arc(g, 30, 72, 6); g.fill(); arc(g, 70, 70, 4); g.fill(); },
  trail(g) { flame(g, 50, 70, 24); g.fill(); g.beginPath(); g.moveTo(18, 84); g.quadraticCurveTo(50, 74, 82, 84); g.stroke(); },
  lance(g) { g.beginPath(); g.moveTo(80, 20); g.lineTo(30, 62); g.lineTo(38, 70); g.closePath(); g.fill(); line(g, 34, 66, 18, 82); for (const [x, y] of [[22, 62], [38, 84]]) line(g, 28, 72, x, y); },
  rime(g) { flake(g, 50, 50, 30); g.beginPath(); g.arc(50, 50, 38, 0, TAU); g.stroke(); },
  spark(g) { bolt(g, 50, 50, 1); g.fill(); },
  bell(g) { bellShape(g, 50, 52, 28); g.fill(); arc(g, 50, 80, 6); g.fill(); g.beginPath(); g.moveTo(18, 30); g.lineTo(26, 36); g.moveTo(82, 30); g.lineTo(74, 36); g.stroke(); },
  halo(g) { g.beginPath(); g.arc(50, 50, 26, 0, TAU); g.stroke(); for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + 0.4; arc(g, 50 + Math.cos(a) * 26, 50 + Math.sin(a) * 26, 7); g.fill(); } },
  prism(g) { g.beginPath(); g.moveTo(50, 18); g.lineTo(80, 74); g.lineTo(20, 74); g.closePath(); g.stroke(); line(g, 6, 52, 40, 50); g.save(); g.lineWidth *= 1.6; line(g, 58, 50, 94, 36); g.restore(); line(g, 58, 54, 94, 56); },
  thorn(g) { for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; g.beginPath(); g.moveTo(50 + Math.cos(a + 0.18) * 12, 50 + Math.sin(a + 0.18) * 12); g.lineTo(50 + Math.cos(a) * 40, 50 + Math.sin(a) * 40); g.lineTo(50 + Math.cos(a - 0.18) * 12, 50 + Math.sin(a - 0.18) * 12); g.fill(); } arc(g, 50, 50, 10); g.fill(); },
  moth(g) { mothShape(g, 50, 50, 1); },
  wick(g) { g.fillRect(44, 50, 12, 34); flame(g, 50, 46, 18); g.fill(); },
  lens(g) { g.beginPath(); g.arc(44, 44, 22, 0, TAU); g.stroke(); line(g, 60, 60, 82, 82); g.beginPath(); g.arc(38, 38, 8, Math.PI, Math.PI * 1.5); g.stroke(); },
  bellows(g) { g.beginPath(); g.moveTo(20, 40); g.lineTo(62, 30); g.lineTo(62, 70); g.lineTo(20, 60); g.closePath(); g.stroke(); line(g, 62, 50, 84, 50); for (const x of [34, 48]) line(g, x, 36, x, 64); },
  mirror(g) { g.beginPath(); g.moveTo(50, 14); g.lineTo(76, 50); g.lineTo(50, 86); g.lineTo(24, 50); g.closePath(); g.stroke(); line(g, 50, 14, 50, 86); line(g, 38, 34, 62, 66); },
  feather(g) { g.beginPath(); g.moveTo(24, 82); g.quadraticCurveTo(40, 30, 78, 18); g.quadraticCurveTo(70, 56, 30, 74); g.closePath(); g.fill(); g.save(); g.strokeStyle = 'rgba(0,0,0,0.5)'; line(g, 26, 80, 70, 26); g.restore(); },
  ward(g) { shield(g); g.stroke(); line(g, 50, 32, 50, 66); line(g, 36, 46, 64, 46); },
  lodestone(g) { g.beginPath(); g.arc(50, 46, 24, Math.PI, 0); g.lineTo(74, 74); g.lineTo(60, 74); g.lineTo(60, 46); g.arc(50, 46, 10, 0, Math.PI, true); g.lineTo(40, 74); g.lineTo(26, 74); g.closePath(); g.fill(); },
  hourglass(g) { g.beginPath(); g.moveTo(28, 18); g.lineTo(72, 18); g.lineTo(52, 50); g.lineTo(72, 82); g.lineTo(28, 82); g.lineTo(48, 50); g.closePath(); g.stroke(); g.beginPath(); g.moveTo(36, 78); g.lineTo(64, 78); g.lineTo(50, 62); g.fill(); },
  flint(g) { g.beginPath(); g.moveTo(30, 70); g.lineTo(42, 26); g.lineTo(70, 34); g.lineTo(74, 70); g.closePath(); g.fill(); for (const [x, y] of [[80, 20], [86, 40], [70, 14]]) line(g, 72, 30, x, y); },
  ashheart(g) { heart(g, 50, 52, 1); g.fill(); },
  oil(g) { g.beginPath(); g.moveTo(50, 16); g.bezierCurveTo(70, 44, 76, 56, 76, 64); g.arc(50, 64, 26, 0, Math.PI); g.bezierCurveTo(24, 56, 30, 44, 50, 16); g.fill(); },
  clover(g) { g.beginPath(); g.arc(50, 50, 30, 0, TAU); g.stroke(); g.beginPath(); g.arc(56, 50, 22, Math.PI * 0.5, Math.PI * 1.5); g.arc(48, 50, 16, Math.PI * 1.5, Math.PI * 0.5, true); g.fill(); },
  crown(g) { g.beginPath(); g.moveTo(18, 72); g.lineTo(22, 32); g.lineTo(38, 52); g.lineTo(50, 24); g.lineTo(62, 52); g.lineTo(78, 32); g.lineTo(82, 72); g.closePath(); g.fill(); },
  wing(g) { mothShape(g, 50, 50, 1.1); },
  drop(g) { SYM.oil(g); },
  heart(g) { heart(g, 50, 52, 1); g.fill(); },
  eye(g) { g.beginPath(); g.moveTo(12, 50); g.quadraticCurveTo(50, 14, 88, 50); g.quadraticCurveTo(50, 86, 12, 50); g.stroke(); arc(g, 50, 50, 12); g.fill(); },
  star(g) { star(g, 50, 52, 5, 34, 14); g.fill(); },
  coin(g) { g.beginPath(); g.arc(50, 50, 30, 0, TAU); g.stroke(); g.beginPath(); g.arc(50, 50, 20, 0, TAU); g.fill(); },
  cloak(g) { g.beginPath(); g.moveTo(50, 16); g.bezierCurveTo(76, 20, 78, 60, 82, 84); g.lineTo(18, 84); g.bezierCurveTo(22, 60, 24, 20, 50, 16); g.fill(); g.save(); g.fillStyle = 'rgba(0,0,0,0.6)'; g.beginPath(); g.ellipse(50, 38, 11, 10, 0, 0, TAU); g.fill(); g.restore(); },
  twin(g) { flame(g, 36, 74, 20); g.fill(); flame(g, 64, 74, 20); g.fill(); },
  jar(g) { g.beginPath(); g.rect(30, 30, 40, 52); g.stroke(); line(g, 36, 22, 64, 22); bolt(g, 50, 56, 0.55); g.fill(); },
  snow(g) { flake(g, 50, 50, 34); },
  phoenix(g) { mothShape(g, 50, 56, 1.0); flame(g, 50, 36, 14); g.fill(); },
  thornIcon(g) { SYM.thorn(g); },
  compass(g) { g.beginPath(); g.arc(50, 50, 32, 0, TAU); g.stroke(); g.beginPath(); g.moveTo(50, 22); g.lineTo(58, 50); g.lineTo(50, 78); g.lineTo(42, 50); g.closePath(); g.fill(); },
  skull(g) { g.beginPath(); g.arc(50, 44, 26, Math.PI, 0); g.lineTo(76, 58); g.lineTo(64, 64); g.lineTo(64, 78); g.lineTo(36, 78); g.lineTo(36, 64); g.lineTo(24, 58); g.closePath(); g.fill(); g.save(); g.fillStyle = 'rgba(0,0,0,0.7)'; arc(g, 40, 48, 7); g.fill(); arc(g, 60, 48, 7); g.fill(); g.restore(); },
  moon(g) { g.beginPath(); g.arc(50, 50, 30, 0.6, TAU - 0.6); g.arc(64, 50, 22, TAU - 1.1, 1.1, true); g.closePath(); g.fill(); },
  bomb(g) { arc(g, 46, 56, 26); g.fill(); g.beginPath(); g.moveTo(62, 36); g.quadraticCurveTo(72, 22, 82, 24); g.stroke(); star(g, 84, 20, 4, 8, 3); g.fill(); },
  sun(g) { arc(g, 50, 50, 16); g.fill(); for (let i = 0; i < 10; i++) { const a = i / 10 * TAU; line(g, 50 + Math.cos(a) * 24, 50 + Math.sin(a) * 24, 50 + Math.cos(a) * 38, 50 + Math.sin(a) * 38); } },
  flame(g) { flame(g, 50, 82, 34); g.fill(); },
  lantern(g) { g.beginPath(); g.rect(34, 32, 32, 42); g.stroke(); line(g, 30, 30, 70, 30); line(g, 30, 76, 70, 76); g.beginPath(); g.arc(50, 24, 8, Math.PI, 0); g.stroke(); flame(g, 50, 68, 12); g.fill(); },
  wind(g) { for (const [y, l] of [[36, 60], [50, 72], [64, 52]]) { g.beginPath(); g.moveTo(16, y); g.lineTo(16 + l, y); g.arc(16 + l, y - 7, 7, Math.PI / 2, -Math.PI / 2, true); g.stroke(); } },
  coil(g) { g.beginPath(); for (let i = 0; i <= 60; i++) { const t = i / 60; g.lineTo(20 + t * 60, 50 + Math.sin(t * TAU * 3) * 16); } g.stroke(); arc(g, 18, 50, 6); g.fill(); arc(g, 82, 50, 6); g.fill(); },
  shard(g) { g.beginPath(); g.moveTo(50, 12); g.lineTo(66, 46); g.lineTo(54, 88); g.lineTo(36, 50); g.closePath(); g.fill(); },
  void(g) { g.beginPath(); g.arc(50, 50, 30, 0, TAU); g.stroke(); g.beginPath(); g.arc(50, 50, 18, 0, TAU); g.lineWidth *= 2; g.stroke(); },
  glimmer(g) { star(g, 50, 50, 4, 32, 10); g.fill(); },
  dust(g) { star(g, 40, 44, 4, 22, 7); g.fill(); star(g, 70, 70, 4, 12, 4); g.fill(); star(g, 72, 26, 4, 8, 3); g.fill(); },
  heal(g) { g.fillRect(42, 20, 16, 60); g.fillRect(20, 42, 60, 16); },
  reroll(g) { g.beginPath(); g.arc(50, 50, 26, 0.3, TAU - 0.5); g.stroke(); g.beginPath(); g.moveTo(78, 36); g.lineTo(78, 56); g.lineTo(62, 48); g.fill(); },
  banish(g) { g.beginPath(); g.arc(50, 50, 30, 0, TAU); g.stroke(); line(g, 28, 28, 72, 72); },
  upgrade(g) { g.beginPath(); g.moveTo(50, 16); g.lineTo(80, 50); g.lineTo(62, 50); g.lineTo(62, 84); g.lineTo(38, 84); g.lineTo(38, 50); g.lineTo(20, 50); g.closePath(); g.fill(); },
  relic(g) { star(g, 50, 50, 6, 34, 18); g.stroke(); arc(g, 50, 50, 10); g.fill(); },
};

function arc(g, x, y, r) { g.beginPath(); g.arc(x, y, r, 0, TAU); }
function line(g, a, b, c, d) { g.beginPath(); g.moveTo(a, b); g.lineTo(c, d); g.stroke(); }
function star(g, x, y, n, R, r) { g.beginPath(); for (let i = 0; i < n * 2; i++) { const a = (i / (n * 2)) * TAU - Math.PI / 2; const rr = i % 2 ? r : R; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } g.closePath(); }
function flame(g, x, y, s) { g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x - s * 0.9, y - s * 0.2, x - s * 0.4, y - s * 1.1, x, y - s * 1.7); g.bezierCurveTo(x + s * 0.1, y - s * 1.1, x + s * 0.9, y - s * 0.7, x + s * 0.6, y - s * 0.2); g.quadraticCurveTo(x + s * 0.5, y, x, y); g.closePath(); }
function flake(g, x, y, R) { for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; line(g, x, y, x + Math.cos(a) * R, y + Math.sin(a) * R); const bx = x + Math.cos(a) * R * 0.6, by = y + Math.sin(a) * R * 0.6; line(g, bx, by, bx + Math.cos(a + 0.7) * R * 0.3, by + Math.sin(a + 0.7) * R * 0.3); line(g, bx, by, bx + Math.cos(a - 0.7) * R * 0.3, by + Math.sin(a - 0.7) * R * 0.3); } }
function bolt(g, x, y, k) { g.beginPath(); g.moveTo(x + 8 * k, y - 40 * k); g.lineTo(x - 18 * k, y + 4 * k); g.lineTo(x - 2 * k, y + 4 * k); g.lineTo(x - 10 * k, y + 40 * k); g.lineTo(x + 20 * k, y - 8 * k); g.lineTo(x + 4 * k, y - 8 * k); g.closePath(); }
function bellShape(g, x, y, s) { g.beginPath(); g.moveTo(x - s * 0.3, y - s); g.quadraticCurveTo(x, y - s * 1.15, x + s * 0.3, y - s); g.bezierCurveTo(x + s * 0.6, y - s * 0.6, x + s * 0.5, y + s * 0.3, x + s, y + s * 0.7); g.lineTo(x - s, y + s * 0.7); g.bezierCurveTo(x - s * 0.5, y + s * 0.3, x - s * 0.6, y - s * 0.6, x - s * 0.3, y - s); g.closePath(); }
function heart(g, x, y, k) { g.beginPath(); g.moveTo(x, y + 28 * k); g.bezierCurveTo(x - 40 * k, y, x - 26 * k, y - 34 * k, x, y - 16 * k); g.bezierCurveTo(x + 26 * k, y - 34 * k, x + 40 * k, y, x, y + 28 * k); g.closePath(); }
function shield(g) { g.beginPath(); g.moveTo(50, 14); g.lineTo(80, 26); g.quadraticCurveTo(80, 66, 50, 86); g.quadraticCurveTo(20, 66, 20, 26); g.closePath(); }
function mothShape(g, x, y, k) {
  for (const s of [-1, 1]) {
    g.beginPath(); g.ellipse(x + s * 20 * k, y - 10 * k, 18 * k, 24 * k, s * 0.6, 0, TAU); g.fill();
    g.beginPath(); g.ellipse(x + s * 16 * k, y + 18 * k, 11 * k, 14 * k, s * -0.4, 0, TAU); g.fill();
  }
  g.save(); g.fillStyle = 'rgba(0,0,0,0.55)'; g.beginPath(); g.ellipse(x, y, 6 * k, 22 * k, 0, 0, TAU); g.fill(); g.restore();
}

/** frame: 'circle' (glyph) | 'diamond' (sigil) | 'hex' (relic) | 'none' */
export function iconURL(sym, col, frame = 'circle', size = 112, opts = {}) {
  const key = sym + col + frame + size + (opts.evo ? 'e' : '') + (opts.dim ? 'd' : '');
  if (cache.has(key)) return cache.get(key);
  const c = domCanvas(size, size), g = c.getContext('2d');
  g.scale(size / 100, size / 100);
  const dim = opts.dim;
  // frame
  const framePath = () => {
    g.beginPath();
    if (frame === 'circle') g.arc(50, 50, 44, 0, TAU);
    else if (frame === 'diamond') { g.moveTo(50, 4); g.lineTo(96, 50); g.lineTo(50, 96); g.lineTo(4, 50); g.closePath(); }
    else if (frame === 'hex') { for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + Math.PI / 6; g.lineTo(50 + Math.cos(a) * 46, 50 + Math.sin(a) * 46); } g.closePath(); }
  };
  if (frame !== 'none') {
    framePath();
    const gr = g.createRadialGradient(50, 40, 4, 50, 50, 50);
    gr.addColorStop(0, mixHex('#2a2540', col, dim ? 0.05 : 0.28)); gr.addColorStop(1, '#0c0a14');
    g.fillStyle = gr; g.fill();
    g.lineWidth = opts.evo ? 4 : 2.5;
    g.strokeStyle = opts.evo ? '#ffe08a' : rgba(col, dim ? 0.3 : 0.85);
    g.stroke();
    if (opts.evo) { g.save(); framePath(); g.lineWidth = 9; g.strokeStyle = 'rgba(255,224,138,0.25)'; g.stroke(); g.restore(); }
  }
  // symbol
  g.save();
  const inner = frame === 'none' ? 1 : 0.62;
  g.translate(50, 50); g.scale(inner, inner); g.translate(-50, -50);
  g.fillStyle = dim ? '#5a5470' : col; g.strokeStyle = dim ? '#5a5470' : col;
  g.lineWidth = 6; g.lineCap = 'round'; g.lineJoin = 'round';
  if (!dim) { g.shadowColor = col; g.shadowBlur = 14; }
  const fn = SYM[sym] || SYM.relic;
  fn(g);
  g.shadowBlur = 0;
  g.restore();
  const url = c.toDataURL();
  cache.set(key, url);
  return url;
}
export const hasSymbol = (s) => !!SYM[s];
