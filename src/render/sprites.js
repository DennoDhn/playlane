// Procedural sprite factory: every graphic in the game is generated here at runtime and cached.
import { makeCanvas } from './canvas.js';
import { hexToRgb, mixHex, rgba, TAU } from '../core/math.js';
import { hash2 } from '../core/rng.js';

const cache = new Map();
function cached(key, fn) {
  let v = cache.get(key);
  if (!v) { v = fn(); cache.set(key, v); }
  return v;
}
export function clearSpriteCache() { cache.clear(); }

// ---------- light & glow ----------
export function lightSprite(col = '#ffffff', soft = 1) {
  return cached('L' + col + soft, () => {
    const S = 256, c = makeCanvas(S, S), g = c.getContext('2d');
    const [r, gg, b] = hexToRgb(col);
    const gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    gr.addColorStop(0, `rgba(${r},${gg},${b},1)`);
    gr.addColorStop(0.3 * soft, `rgba(${r},${gg},${b},0.93)`);
    gr.addColorStop(0.58, `rgba(${r},${gg},${b},0.62)`);
    gr.addColorStop(0.8, `rgba(${r},${gg},${b},0.24)`);
    gr.addColorStop(1, `rgba(${r},${gg},${b},0)`);
    g.fillStyle = gr; g.fillRect(0, 0, S, S);
    return c;
  });
}
export function glowSprite(col) {
  return cached('G' + col, () => {
    const S = 64, c = makeCanvas(S, S), g = c.getContext('2d');
    const [r, gg, b] = hexToRgb(col);
    const gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    gr.addColorStop(0, `rgba(255,255,255,1)`);
    gr.addColorStop(0.12, `rgba(${Math.min(255, r + 80)},${Math.min(255, gg + 80)},${Math.min(255, b + 80)},0.95)`);
    gr.addColorStop(0.35, `rgba(${r},${gg},${b},0.5)`);
    gr.addColorStop(1, `rgba(${r},${gg},${b},0)`);
    g.fillStyle = gr; g.fillRect(0, 0, S, S);
    return c;
  });
}

// ---------- enemies ----------
export const EYE_COL = { shade: '#ffe3a0', skitter: '#ffb36b', lurker: '#ff8a5c', spitter: '#b8ff9a', dasher: '#ff6b6b', splitter: '#ffd27a', snuffer: '#8fe8ff', circler: '#e0b8ff', bomber: '#ffb347', golden: '#fff7c2', bellguard: '#9ff0ff' };
// eye offsets (relative to radius) for emissive pass
export const EYES = {
  shade: [[-0.3, -0.25], [0.3, -0.25]], skitter: [[-0.25, -0.1], [0.25, -0.1]], lurker: [[-0.28, -0.32], [0.28, -0.32], [0, -0.12]],
  spitter: [[-0.32, -0.35], [0.32, -0.35]], dasher: [[-0.22, -0.2], [0.22, -0.2]], splitter: [[-0.5, -0.2], [0.42, -0.25]],
  snuffer: [[-0.25, 0.0], [0.25, 0.0]], circler: [[-0.2, -0.15], [0.2, -0.15]], bomber: [[-0.3, -0.3], [0.3, -0.3]],
  golden: [[-0.3, -0.25], [0.3, -0.25]], bellguard: [[-0.25, -0.3], [0.25, -0.3]],
};
export const ENEMY_FRAMES = 8;

function inkBody(g, pts, fill, rim) {
  g.beginPath();
  g.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i <= pts.length; i++) {
    const a = pts[i % pts.length], b = pts[(i + 1) % pts.length];
    g.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
  }
  g.closePath();
  g.fillStyle = fill; g.fill();
  if (rim) { g.strokeStyle = rim; g.lineWidth = 2.2; g.stroke(); }
}

function blobPoints(R, n, f, wob, seed, squashY = 1, extra) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    let r = R * (1 + wob * Math.sin(a * 3 + f * TAU / ENEMY_FRAMES + seed) * 0.5 + wob * 0.5 * Math.sin(a * 5 - f + seed * 2));
    if (extra) r *= extra(a);
    pts.push([Math.cos(a) * r, Math.sin(a) * r * squashY]);
  }
  return pts;
}

function tendrils(g, R, f, n, len, col, width) {
  g.strokeStyle = col; g.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const bx = (i / (n - 1) - 0.5) * R * 1.3;
    const ph = f / ENEMY_FRAMES * TAU + i * 1.7;
    g.lineWidth = width * (1 - Math.abs(i / (n - 1) - 0.5));
    g.beginPath();
    g.moveTo(bx, R * 0.3);
    g.bezierCurveTo(bx + Math.sin(ph) * R * 0.3, R * 0.3 + len * 0.4, bx - Math.sin(ph + 1) * R * 0.35, R * 0.3 + len * 0.75, bx + Math.sin(ph + 2) * R * 0.25, R * 0.3 + len);
    g.stroke();
  }
}

/** Returns a canvas for an enemy type/frame. Sprites are drawn at 2× for crispness. */
export function enemySprite(type, frame, palette, elite, white = false) {
  const key = `E${type}|${frame}|${palette.rim}|${elite ? 1 : 0}|${white ? 1 : 0}`;
  return cached(key, () => {
    const R = 32; // logical radius in sprite space
    const S = 2, W = R * 4.4;
    const c = makeCanvas(W * S, W * S), g = c.getContext('2d');
    g.scale(S, S); g.translate(W / 2, W / 2);
    const body = white ? '#ffffff' : palette.body;
    const rim = white ? '#ffffff' : palette.rim;
    const mid = white ? '#ffffff' : palette.mid;
    const f = frame;
    if (elite && !white) {
      g.save();
      g.globalAlpha = 0.35;
      g.fillStyle = palette.eliteAura;
      g.beginPath(); g.arc(0, 0, R * 1.35, 0, TAU); g.fill();
      g.restore();
    }
    switch (type) {
      case 'skitter': {
        g.strokeStyle = body; g.lineWidth = 3; g.lineCap = 'round';
        for (let i = 0; i < 6; i++) {
          const side = i < 3 ? -1 : 1, k = i % 3;
          const ph = Math.sin(f / ENEMY_FRAMES * TAU * 2 + i * 2) * 0.3;
          const a = (side < 0 ? Math.PI : 0) + (k - 1) * 0.6 * side + ph;
          g.beginPath(); g.moveTo(0, 0);
          const mx = Math.cos(a) * R * 0.8, my = Math.sin(a) * R * 0.8 - R * 0.35;
          g.quadraticCurveTo(mx, my, Math.cos(a) * R * 1.25, Math.sin(a) * R * 1.0 + R * 0.25);
          g.stroke();
        }
        inkBody(g, blobPoints(R * 0.62, 14, f, 0.12, 1, 0.85), body, rim);
        break;
      }
      case 'lurker': {
        tendrils(g, R * 1.1, f, 5, R * 0.7, body, 9);
        inkBody(g, blobPoints(R, 18, f, 0.08, 2, 0.88, (a) => 1 + 0.18 * Math.max(0, -Math.sin(a))), body, rim);
        g.fillStyle = body;
        for (const s of [-1, 1]) {
          g.beginPath(); g.moveTo(s * R * 0.45, -R * 0.6);
          g.quadraticCurveTo(s * R * 1.1, -R * 1.3, s * R * 0.85, -R * 1.65);
          g.quadraticCurveTo(s * R * 0.75, -R * 1.1, s * R * 0.2, -R * 0.75); g.fill();
        }
        g.fillStyle = mid; g.globalAlpha = 0.5;
        g.beginPath(); g.ellipse(0, R * 0.15, R * 0.55, R * 0.35, 0, 0, TAU); g.fill();
        break;
      }
      case 'spitter': {
        tendrils(g, R * 0.8, f, 4, R * 0.6, body, 6);
        inkBody(g, blobPoints(R * 0.85, 16, f, 0.1, 3, 1), body, rim);
        g.fillStyle = mid; g.beginPath(); g.ellipse(0, R * 0.12, R * 0.32, R * 0.24 + Math.sin(f) * 2, 0, 0, TAU); g.fill();
        g.fillStyle = '#05040a'; g.beginPath(); g.ellipse(0, R * 0.14, R * 0.2, R * 0.14, 0, 0, TAU); g.fill();
        break;
      }
      case 'dasher': {
        g.fillStyle = body;
        g.beginPath();
        g.moveTo(0, -R * 1.2); g.lineTo(R * 0.6, -R * 0.1); g.lineTo(R * 0.3, R * 0.9); g.lineTo(0, R * 1.3); g.lineTo(-R * 0.3, R * 0.9); g.lineTo(-R * 0.6, -R * 0.1); g.closePath(); g.fill();
        g.strokeStyle = rim; g.lineWidth = 1.5; g.stroke();
        for (let i = 0; i < 4; i++) {
          const y = -R * 0.2 + i * R * 0.35, s = i % 2 ? 1 : -1;
          g.beginPath(); g.moveTo(s * R * 0.35, y); g.lineTo(s * R * (0.95 + 0.1 * Math.sin(f + i)), y + R * 0.25); g.lineTo(s * R * 0.3, y + R * 0.2); g.fill();
        }
        break;
      }
      case 'splitter': {
        tendrils(g, R, f, 4, R * 0.6, body, 7);
        g.save(); g.translate(-R * 0.35, 0); inkBody(g, blobPoints(R * 0.7, 14, f, 0.1, 4), body, rim); g.restore();
        g.save(); g.translate(R * 0.38, -R * 0.05); inkBody(g, blobPoints(R * 0.62, 14, f + 3, 0.12, 5), body, rim); g.restore();
        g.strokeStyle = mid; g.lineWidth = 2; g.beginPath(); g.moveTo(0, -R * 0.5); g.lineTo(R * 0.05, -R * 0.1); g.lineTo(-R * 0.05, R * 0.2); g.lineTo(0, R * 0.5); g.stroke();
        break;
      }
      case 'snuffer': {
        tendrils(g, R * 0.9, f, 5, R * 0.8, body, 7);
        inkBody(g, blobPoints(R * 0.78, 16, f, 0.07, 6, 1.05), body, rim);
        // candle-snuffer hat
        const brass = white ? '#fff' : '#9a7a44';
        g.fillStyle = brass;
        g.beginPath(); g.moveTo(-R * 0.75, -R * 0.35); g.quadraticCurveTo(0, -R * 0.55, R * 0.75, -R * 0.35);
        g.lineTo(R * 0.18, -R * 1.55); g.quadraticCurveTo(0, -R * 1.7, -R * 0.18, -R * 1.55); g.closePath(); g.fill();
        g.strokeStyle = white ? '#fff' : '#d9b56a'; g.lineWidth = 1.5; g.stroke();
        g.fillStyle = white ? '#fff' : '#c9a35a';
        g.beginPath(); g.ellipse(0, -R * 0.38, R * 0.8, R * 0.14, 0, 0, TAU); g.fill();
        break;
      }
      case 'circler': {
        g.fillStyle = body;
        const flap = Math.sin(f / ENEMY_FRAMES * TAU) * 0.35;
        for (const s of [-1, 1]) {
          g.beginPath(); g.moveTo(0, -R * 0.1);
          g.quadraticCurveTo(s * R * 0.9, -R * (0.9 + flap), s * R * 1.5, -R * (0.3 + flap));
          g.lineTo(s * R * 1.15, R * 0.05); g.lineTo(s * R * 1.25, R * 0.35 - flap * R * 0.3);
          g.lineTo(s * R * 0.8, R * 0.2); g.lineTo(s * R * 0.7, R * 0.45);
          g.quadraticCurveTo(s * R * 0.4, R * 0.2, 0, R * 0.3); g.fill();
        }
        inkBody(g, blobPoints(R * 0.5, 12, f, 0.08, 7, 1.2), body, rim);
        break;
      }
      case 'bomber': {
        inkBody(g, blobPoints(R * 0.95, 18, f, 0.05, 8, 0.95), body, rim);
        g.strokeStyle = white ? '#fff' : '#ff6a2a'; g.lineWidth = 2.2; g.lineCap = 'round';
        g.globalAlpha = 0.9;
        for (let i = 0; i < 5; i++) {
          const a = i * 1.3 + 0.4;
          g.beginPath(); g.moveTo(Math.cos(a) * R * 0.15, Math.sin(a) * R * 0.15 + R * 0.1);
          g.lineTo(Math.cos(a + 0.2) * R * 0.5, Math.sin(a + 0.2) * R * 0.5 + R * 0.1);
          g.lineTo(Math.cos(a - 0.1) * R * 0.75, Math.sin(a - 0.1) * R * 0.75 + R * 0.1);
          g.stroke();
        }
        g.globalAlpha = 1;
        break;
      }
      case 'bellguard': {
        tendrils(g, R, f, 5, R * 0.7, body, 8);
        inkBody(g, blobPoints(R * 0.95, 16, f, 0.06, 9, 0.95), body, rim);
        g.strokeStyle = white ? '#fff' : '#6d7f8a'; g.lineWidth = 3;
        for (let i = -2; i <= 2; i++) { g.beginPath(); g.moveTo(i * R * 0.3, -R * 0.8); g.lineTo(i * R * 0.3, R * 0.7); g.stroke(); }
        g.beginPath(); g.ellipse(0, -R * 0.05, R * 0.85, R * 0.75, 0, 0, TAU); g.stroke();
        break;
      }
      case 'golden': {
        tendrils(g, R * 0.9, f, 4, R * 0.7, white ? '#fff' : '#8a6a1d', 7);
        inkBody(g, blobPoints(R * 0.85, 16, f, 0.1, 10), white ? '#fff' : '#c79a2e', white ? '#fff' : '#ffe9a0');
        g.fillStyle = white ? '#fff' : '#ffe9a0'; g.globalAlpha = 0.5;
        g.beginPath(); g.ellipse(-R * 0.25, -R * 0.35, R * 0.25, R * 0.15, -0.5, 0, TAU); g.fill();
        g.globalAlpha = 1;
        break;
      }
      default: { // shade
        tendrils(g, R * 0.95, f, 5, R * 0.9, body, 8);
        inkBody(g, blobPoints(R * 0.85, 16, f, 0.1, 11, 1.05, (a) => 1 + 0.15 * Math.max(0, -Math.sin(a))), body, rim);
        g.fillStyle = mid; g.globalAlpha = 0.45;
        g.beginPath(); g.ellipse(-R * 0.2, -R * 0.4, R * 0.35, R * 0.18, -0.4, 0, TAU); g.fill();
        g.globalAlpha = 1;
      }
    }
    return { c, size: W, R };
  });
}

export function enemyPalette(biome, B) {
  return cached('P' + biome, () => ({
    body: mixHex('#15121f', B.fog, 0.3),
    mid: mixHex('#3a3358', B.accent, 0.22),
    rim: mixHex('#6a5f99', B.accent, 0.45),
    eliteAura: mixHex('#ff3d5a', B.accent, 0.2),
  }));
}

// ---------- obstacles ----------
export function obstacleSprite(kind, v, B, R) {
  const key = `O${kind}|${v}|${B.accent}|${Math.round(R)}`;
  return cached(key, () => {
    const S = 2, W = R * 3, H = R * 5.4;
    const c = makeCanvas(W * S, H * S), g = c.getContext('2d');
    g.scale(S, S);
    const ox = W / 2, oy = H - R * 1.1; // ground anchor (center of footprint)
    const rr = (i) => hash2(v * 13 + i, R | 0, 77);
    const shadeCol = (base, k) => mixHex(base, '#000000', k);
    g.translate(ox, oy);
    switch (kind) {
      case 'menhir': case 'monolith': {
        const h = R * (2.6 + rr(1) * 1.2), w = R * (0.9 + rr(2) * 0.3);
        const base = kind === 'monolith' ? '#1b1626' : '#4a4540';
        const lean = (rr(3) - 0.5) * R * 0.4;
        const gr = g.createLinearGradient(-w, 0, w, 0);
        gr.addColorStop(0, shadeCol(base, 0.45)); gr.addColorStop(0.45, base); gr.addColorStop(1, shadeCol(base, 0.65));
        g.fillStyle = gr;
        g.beginPath(); g.moveTo(-w, R * 0.2); g.lineTo(-w * 0.85 + lean, -h); g.quadraticCurveTo(lean, -h - R * 0.5, w * 0.8 + lean, -h + R * 0.2); g.lineTo(w, R * 0.2);
        g.quadraticCurveTo(0, R * 0.55, -w, R * 0.2); g.fill();
        // moss / rune
        g.strokeStyle = kind === 'monolith' ? rgba(B.accent, 0.8) : 'rgba(30,26,24,0.7)'; g.lineWidth = 2;
        g.beginPath(); const ry = -h * 0.55; g.moveTo(lean * 0.5 - 4, ry - 8); g.lineTo(lean * 0.5 + 4, ry); g.lineTo(lean * 0.5 - 4, ry + 8); g.moveTo(lean * 0.5, ry - 12); g.lineTo(lean * 0.5, ry + 12); g.stroke();
        g.fillStyle = 'rgba(120,140,90,0.35)'; g.beginPath(); g.ellipse(-w * 0.3, -R * 0.2, w * 0.5, R * 0.3, 0.3, 0, TAU); g.fill();
        break;
      }
      case 'deadtree': {
        g.strokeStyle = '#2b211b'; g.lineCap = 'round';
        const branch = (x, y, a, len, wdt, d) => {
          if (d > 4 || len < 4) return;
          const x2 = x + Math.cos(a) * len, y2 = y + Math.sin(a) * len;
          g.lineWidth = wdt; g.beginPath(); g.moveTo(x, y); g.lineTo(x2, y2); g.stroke();
          branch(x2, y2, a - 0.45 - rr(d * 3) * 0.3, len * 0.68, wdt * 0.62, d + 1);
          branch(x2, y2, a + 0.4 + rr(d * 5) * 0.3, len * 0.62, wdt * 0.6, d + 1);
        };
        g.fillStyle = '#2b211b';
        g.beginPath(); g.ellipse(0, 0, R * 0.55, R * 0.25, 0, 0, TAU); g.fill();
        branch(0, 0, -Math.PI / 2 + (rr(9) - 0.5) * 0.3, R * 1.7, R * 0.55, 0);
        break;
      }
      case 'pillar': {
        const h = R * (1.4 + rr(1) * 2.2), w = R * 0.75;
        const gr = g.createLinearGradient(-w, 0, w, 0);
        gr.addColorStop(0, '#2a3a40'); gr.addColorStop(0.4, '#6f8890'); gr.addColorStop(1, '#22313a');
        g.fillStyle = gr; g.fillRect(-w, -h, w * 2, h + R * 0.2);
        g.strokeStyle = 'rgba(10,20,25,0.5)'; g.lineWidth = 1.2;
        for (let i = -2; i <= 2; i++) { g.beginPath(); g.moveTo(i * w * 0.38, -h); g.lineTo(i * w * 0.38, R * 0.2); g.stroke(); }
        // broken top
        g.fillStyle = '#7d969c';
        g.beginPath(); g.moveTo(-w, -h); for (let i = 0; i <= 6; i++) g.lineTo(-w + (i / 6) * w * 2, -h - rr(i + 10) * R * 0.5); g.lineTo(w, -h); g.fill();
        g.fillStyle = '#3c4f56'; g.fillRect(-w * 1.15, -R * 0.1, w * 2.3, R * 0.35);
        g.fillStyle = 'rgba(95,224,255,0.18)'; g.beginPath(); g.ellipse(0, R * 0.3, R * 1.1, R * 0.35, 0, 0, TAU); g.fill();
        break;
      }
      case 'shelf': {
        const w = R * 1.2, h = R * 1.8;
        g.fillStyle = '#2b2018'; g.fillRect(-w, -h, w * 2, h + R * 0.2);
        const cols = ['#5a2f2f', '#2f4a5a', '#4a5a2f', '#6a5530', '#3d2f5a'];
        for (let row = 0; row < 3; row++) {
          const y = -h + R * 0.15 + row * h * 0.32;
          let x = -w + 4;
          while (x < w - 6) {
            const bw = 3 + rr(x + row * 40) * 5, bh = h * 0.24 * (0.7 + rr(x * 2 + row) * 0.3);
            g.fillStyle = cols[Math.floor(rr(x + row * 7) * cols.length)];
            g.fillRect(x, y + h * 0.26 - bh, bw, bh);
            x += bw + 1;
          }
          g.fillStyle = '#3e2e22'; g.fillRect(-w, y + h * 0.26, w * 2, 3);
        }
        g.fillStyle = 'rgba(95,224,255,0.15)'; g.fillRect(-w, -R * 0.1, w * 2, R * 0.3);
        break;
      }
      case 'tree': {
        g.fillStyle = '#2a1f17'; g.fillRect(-R * 0.3, -R * 1.4, R * 0.6, R * 1.5);
        g.beginPath(); g.ellipse(0, 0, R * 0.6, R * 0.25, 0, 0, TAU); g.fill();
        const greens = ['#17301f', '#1f3d27', '#285034', '#2f5c3a'];
        for (let i = 0; i < 9; i++) {
          const a = rr(i) * TAU, d = rr(i + 20) * R * 0.8;
          g.fillStyle = greens[i % 4];
          g.beginPath(); g.arc(Math.cos(a) * d, -R * 2.1 + Math.sin(a) * d * 0.6, R * (0.6 + rr(i + 40) * 0.4), 0, TAU); g.fill();
        }
        g.fillStyle = 'rgba(142,229,154,0.18)';
        g.beginPath(); g.arc(-R * 0.3, -R * 2.5, R * 0.5, 0, TAU); g.fill();
        break;
      }
      case 'stump': {
        g.fillStyle = '#2e2219'; g.beginPath(); g.ellipse(0, -R * 0.4, R * 0.9, R * 0.45, 0, 0, TAU); g.fill();
        g.fillRect(-R * 0.9, -R * 0.4, R * 1.8, R * 0.6);
        g.beginPath(); g.ellipse(0, R * 0.2, R * 0.9, R * 0.4, 0, 0, TAU); g.fill();
        g.fillStyle = '#5a4430'; g.beginPath(); g.ellipse(0, -R * 0.4, R * 0.78, R * 0.36, 0, 0, TAU); g.fill();
        g.strokeStyle = '#3e2e20'; g.lineWidth = 1;
        for (let i = 1; i < 4; i++) { g.beginPath(); g.ellipse(0, -R * 0.4, R * 0.2 * i, R * 0.09 * i, 0, 0, TAU); g.stroke(); }
        g.fillStyle = '#284a2f'; g.beginPath(); g.ellipse(R * 0.4, R * 0.1, R * 0.5, R * 0.2, 0, 0, TAU); g.fill();
        break;
      }
      case 'gear': {
        const rad = R * 1.15;
        g.save(); g.translate(0, -rad * 0.75); g.scale(1, 0.9);
        g.fillStyle = '#5a4428';
        g.beginPath();
        const teeth = 10;
        for (let i = 0; i < teeth * 2; i++) {
          const a = (i / (teeth * 2)) * TAU + rr(1);
          const r = i % 2 ? rad : rad * 1.18;
          g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        g.closePath(); g.fill();
        const gr = g.createRadialGradient(-rad * 0.3, -rad * 0.3, 0, 0, 0, rad);
        gr.addColorStop(0, '#c9a066'); gr.addColorStop(1, '#6b4f2c');
        g.fillStyle = gr; g.beginPath(); g.arc(0, 0, rad * 0.92, 0, TAU); g.fill();
        g.fillStyle = '#2b2116'; g.beginPath(); g.arc(0, 0, rad * 0.3, 0, TAU); g.fill();
        for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; g.beginPath(); g.arc(Math.cos(a) * rad * 0.6, Math.sin(a) * rad * 0.6, rad * 0.13, 0, TAU); g.fill(); }
        g.restore();
        break;
      }
      case 'pipe': {
        const h = R * (2 + rr(1) * 1.5), w = R * 0.55;
        const gr = g.createLinearGradient(-w, 0, w, 0);
        gr.addColorStop(0, '#3a2a1a'); gr.addColorStop(0.35, '#b07a3c'); gr.addColorStop(0.6, '#7a5226'); gr.addColorStop(1, '#2a1d12');
        g.fillStyle = gr; g.fillRect(-w, -h, w * 2, h + R * 0.2);
        g.fillStyle = '#8c6030';
        for (const y of [-h, -h * 0.5, 0]) g.fillRect(-w * 1.25, y - 3, w * 2.5, 6);
        g.fillStyle = '#ffb347'; g.globalAlpha = 0.7; g.beginPath(); g.arc(0, -h * 0.75, w * 0.35, 0, TAU); g.fill(); g.globalAlpha = 1;
        break;
      }
      case 'crystal': {
        const n = 3 + Math.floor(rr(1) * 3);
        for (let i = 0; i < n; i++) {
          const a = -Math.PI / 2 + (rr(i + 3) - 0.5) * 1.3;
          const len = R * (1.2 + rr(i + 7) * 1.6), w = R * (0.25 + rr(i + 11) * 0.2);
          const bx = (rr(i + 13) - 0.5) * R;
          g.save(); g.translate(bx, 0); g.rotate(a + Math.PI / 2);
          const gr = g.createLinearGradient(-w, 0, w, 0);
          gr.addColorStop(0, '#2a1840'); gr.addColorStop(0.5, '#7a4fc0'); gr.addColorStop(1, '#3a2260');
          g.fillStyle = gr;
          g.beginPath(); g.moveTo(-w, 0); g.lineTo(-w * 0.8, -len * 0.8); g.lineTo(0, -len); g.lineTo(w * 0.8, -len * 0.8); g.lineTo(w, 0); g.closePath(); g.fill();
          g.strokeStyle = 'rgba(220,190,255,0.5)'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -len); g.stroke();
          g.restore();
        }
        break;
      }
    }
    return { c, W, H, ax: ox, ay: oy, S };
  });
}

// ---------- pickups ----------
export function emberColor(v) { return v >= 20 ? '#c08bff' : v >= 5 ? '#6fd8ff' : '#ffa24a'; }
