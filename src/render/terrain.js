// Procedural ground: the world is cut into chunks that are painted once and cached.
import { makeCanvas } from './canvas.js';
import { fbm, hash2, valueNoise } from '../core/rng.js';
import { hexToRgb, mixHex, rgba, TAU } from '../core/math.js';
import { WORLD_R } from '../sim/state.js';

export const CHUNK = 256;

export class Terrain {
  constructor() { this.cache = new Map(); this.key = ''; this.res = 1; this.queue = 0; }
  reset(biome, B, seed, res) {
    const key = biome + '|' + seed + '|' + res;
    if (key === this.key) return;
    this.key = key; this.cache.clear(); this.biome = biome; this.B = B; this.seed = seed % 100000; this.res = res;
  }
  get(cx, cy, allowGen) {
    const k = cx + ',' + cy;
    let ch = this.cache.get(k);
    if (ch) { ch.used = performance.now(); return ch; }
    if (!allowGen) return null;
    ch = this.generate(cx, cy);
    ch.used = performance.now();
    this.cache.set(k, ch);
    if (this.cache.size > 90) {
      let oldK = null, oldT = Infinity;
      for (const [kk, v] of this.cache) if (v.used < oldT) { oldT = v.used; oldK = kk; }
      this.cache.delete(oldK);
    }
    return ch;
  }
  generate(cx, cy) {
    const B = this.B, res = this.res, seed = this.seed;
    const N = Math.round(CHUNK * res);
    const c = makeCanvas(N, N), g = c.getContext('2d');
    const x0 = cx * CHUNK, y0 = cy * CHUNK;
    const lights = [];
    // 1. smooth colour field via a tiny upscaled noise image
    const M = 20;
    const small = makeCanvas(M, M), sg = small.getContext('2d');
    const img = sg.createImageData(M, M);
    const c0 = hexToRgb(B.ground[0]), c1 = hexToRgb(B.ground[1]), c2 = hexToRgb(B.ground[2]);
    for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
      const wx = x0 + (i / (M - 1)) * CHUNK, wy = y0 + (j / (M - 1)) * CHUNK;
      const n = fbm(wx / 420, wy / 420, seed, 4);
      const m = valueNoise(wx / 140, wy / 140, seed + 9);
      const o = (j * M + i) * 4;
      let col;
      if (n > 0.5) { const t = Math.min(1, (n - 0.5) * 3); col = c0.map((v, k) => v + (c1[k] - v) * t); }
      else { const t = Math.min(1, (0.5 - n) * 3); col = c0.map((v, k) => v + (c2[k] - v) * t); }
      const lum = 0.9 + m * 0.2;
      img.data[o] = col[0] * lum; img.data[o + 1] = col[1] * lum; img.data[o + 2] = col[2] * lum; img.data[o + 3] = 255;
    }
    sg.putImageData(img, 0, 0);
    g.imageSmoothingEnabled = true;
    const step = N / (M - 1);
    g.drawImage(small, -step / 2, -step / 2, N + step, N + step);
    g.scale(res, res);
    // 2. grain speckles
    const rnd = (i) => hash2(cx * 1000 + i, cy * 1000 - i, seed);
    for (let i = 0; i < 260; i++) {
      const x = rnd(i) * CHUNK, y = rnd(i + 999) * CHUNK, s = 0.6 + rnd(i + 3) * 1.8;
      g.fillStyle = rnd(i + 7) > 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.09)';
      g.fillRect(x, y, s, s);
    }
    // 3. biome features
    const R = (i) => rnd(i * 17 + 5000);
    const feat = this.biome;
    const stone = (x, y, w, h, base) => {
      g.fillStyle = 'rgba(0,0,0,0.28)'; g.beginPath(); g.ellipse(x + w * 0.15, y + h * 0.35, w, h * 0.8, 0, 0, TAU); g.fill();
      const gr = g.createLinearGradient(x, y - h, x, y + h);
      gr.addColorStop(0, mixHex(base, '#ffffff', 0.18)); gr.addColorStop(1, mixHex(base, '#000000', 0.35));
      g.fillStyle = gr; g.beginPath(); g.ellipse(x, y, w, h, 0, 0, TAU); g.fill();
    };
    const tuft = (x, y, col, n = 6, h = 9) => {
      g.strokeStyle = col; g.lineWidth = 1.1; g.lineCap = 'round';
      for (let k = 0; k < n; k++) {
        const a = -Math.PI / 2 + (R(x + k) - 0.5) * 1.4;
        g.beginPath(); g.moveTo(x + (k - n / 2) * 1.3, y);
        g.quadraticCurveTo(x + Math.cos(a) * h * 0.5, y + Math.sin(a) * h * 0.6, x + Math.cos(a) * h + (k - n / 2), y + Math.sin(a) * h);
        g.stroke();
      }
    };
    const crack = (x, y, len, col, w = 1.2) => {
      g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(x, y);
      let a = R(x * 3) * TAU;
      for (let k = 0; k < 6; k++) { a += (R(x + y + k) - 0.5) * 1.4; x += Math.cos(a) * len / 6; y += Math.sin(a) * len / 6; g.lineTo(x, y); }
      g.stroke();
    };
    if (feat === 'moor') {
      for (let i = 0; i < 26; i++) tuft(R(i) * CHUNK, R(i + 50) * CHUNK, R(i + 9) > 0.5 ? '#5d5140' : '#463d30', 5 + (i % 4), 7 + R(i + 3) * 7);
      for (let i = 0; i < 7; i++) stone(R(i + 100) * CHUNK, R(i + 150) * CHUNK, 3 + R(i + 120) * 7, 2 + R(i + 130) * 4, '#4b443d');
      for (let i = 0; i < 3; i++) crack(R(i + 200) * CHUNK, R(i + 230) * CHUNK, 40 + R(i + 260) * 50, 'rgba(10,6,4,0.55)', 1.6);
      if (R(300) > 0.55) {
        const x = R(301) * CHUNK, y = R(302) * CHUNK;
        crack(x, y, 46, 'rgba(255,110,40,0.75)', 1.4);
        lights.push({ x: x0 + x, y: y0 + y, r: 70, col: '#ff6a2a', i: 0.55 });
      }
      if (R(310) > 0.8) { // bones
        g.strokeStyle = '#a89c88'; g.lineWidth = 2; const x = R(311) * CHUNK, y = R(312) * CHUNK;
        for (let k = 0; k < 4; k++) { g.beginPath(); g.arc(x, y + k * 3, 6, 3.6, 5.8); g.stroke(); }
      }
    } else if (feat === 'archive') {
      // flooded stone tiles
      const T = 32;
      for (let ty = 0; ty < CHUNK; ty += T) for (let tx = 0; tx < CHUNK; tx += T) {
        const wx = x0 + tx, wy = y0 + ty;
        const k = hash2(Math.floor(wx / T), Math.floor(wy / T), seed);
        if (fbm(wx / 300, wy / 300, seed + 4) > 0.47) {
          g.fillStyle = k > 0.5 ? 'rgba(120,150,160,0.16)' : 'rgba(80,110,120,0.13)';
          g.fillRect(tx + 1, ty + 1, T - 2, T - 2);
          g.strokeStyle = 'rgba(5,10,14,0.45)'; g.lineWidth = 1; g.strokeRect(tx + 0.5, ty + 0.5, T - 1, T - 1);
        }
      }
      for (let i = 0; i < 3; i++) {
        if (R(i + 400) < 0.5) continue;
        const x = R(i + 410) * CHUNK, y = R(i + 420) * CHUNK, w = 20 + R(i + 430) * 40;
        g.fillStyle = 'rgba(6,18,26,0.8)'; g.beginPath(); g.ellipse(x, y, w, w * 0.55, R(i) * 3, 0, TAU); g.fill();
        g.strokeStyle = 'rgba(95,224,255,0.35)'; g.lineWidth = 1.2; g.stroke();
        g.fillStyle = 'rgba(150,235,255,0.12)'; g.beginPath(); g.ellipse(x - w * 0.3, y - w * 0.15, w * 0.3, w * 0.1, 0, 0, TAU); g.fill();
        if (R(i + 440) > 0.6) lights.push({ x: x0 + x, y: y0 + y, r: w * 2.2, col: '#3fc8ff', i: 0.5 });
      }
      for (let i = 0; i < 4; i++) { // floating pages
        const x = R(i + 500) * CHUNK, y = R(i + 510) * CHUNK;
        g.save(); g.translate(x, y); g.rotate(R(i + 520) * 6);
        g.fillStyle = 'rgba(210,200,170,0.5)'; g.fillRect(-5, -7, 10, 14);
        g.fillStyle = 'rgba(60,50,40,0.5)'; for (let l = 0; l < 4; l++) g.fillRect(-3.5, -5 + l * 3, 7, 0.8);
        g.restore();
      }
    } else if (feat === 'grove') {
      for (let i = 0; i < 10; i++) {
        const x = R(i) * CHUNK, y = R(i + 30) * CHUNK, w = 14 + R(i + 60) * 30;
        g.fillStyle = R(i + 90) > 0.5 ? 'rgba(60,110,60,0.3)' : 'rgba(40,85,50,0.35)';
        g.beginPath(); g.ellipse(x, y, w, w * 0.6, R(i) * 3, 0, TAU); g.fill();
      }
      for (let i = 0; i < 18; i++) tuft(R(i + 120) * CHUNK, R(i + 140) * CHUNK, R(i + 7) > 0.5 ? '#3f7a47' : '#2e5e3a', 7, 10 + R(i) * 8);
      for (let i = 0; i < 2; i++) { // roots
        g.strokeStyle = '#2a1d14'; g.lineWidth = 3; crack(R(i + 600) * CHUNK, R(i + 610) * CHUNK, 70, '#2a1d14', 3);
      }
      const nm = R(700) > 0.45 ? 1 + Math.floor(R(701) * 3) : 0;
      for (let i = 0; i < nm; i++) {
        const x = R(i + 710) * CHUNK, y = R(i + 720) * CHUNK;
        const col = R(i + 730) > 0.5 ? '#7dffb0' : '#c59bff';
        for (let k = 0; k < 3; k++) {
          const mx = x + (k - 1) * 6, my = y + (k % 2) * 4;
          g.fillStyle = '#d8d0c0'; g.fillRect(mx - 1, my - 6, 2, 6);
          g.fillStyle = col; g.beginPath(); g.ellipse(mx, my - 6, 4.5, 2.6, 0, Math.PI, TAU); g.fill();
        }
        lights.push({ x: x0 + x, y: y0 + y, r: 85, col, i: 0.6 });
      }
    } else if (feat === 'clock') {
      const T = 64;
      for (let ty = 0; ty < CHUNK; ty += T) for (let tx = 0; tx < CHUNK; tx += T) {
        const wx = x0 + tx, wy = y0 + ty;
        if (fbm(wx / 260, wy / 260, seed + 2) > 0.5) {
          const gr = g.createLinearGradient(tx, ty, tx + T, ty + T);
          gr.addColorStop(0, 'rgba(150,110,60,0.22)'); gr.addColorStop(1, 'rgba(60,40,20,0.25)');
          g.fillStyle = gr; g.fillRect(tx + 2, ty + 2, T - 4, T - 4);
          g.fillStyle = 'rgba(210,170,100,0.35)';
          for (const [a, b] of [[6, 6], [T - 6, 6], [6, T - 6], [T - 6, T - 6]]) { g.beginPath(); g.arc(tx + a, ty + b, 1.8, 0, TAU); g.fill(); }
        }
      }
      if (R(800) > 0.5) { // embedded cog
        const x = R(801) * CHUNK, y = R(802) * CHUNK, r = 14 + R(803) * 20;
        g.strokeStyle = 'rgba(120,85,45,0.6)'; g.lineWidth = 4; g.beginPath(); g.arc(x, y, r, 0, TAU); g.stroke();
        for (let k = 0; k < 10; k++) { const a = k / 10 * TAU; g.beginPath(); g.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r); g.lineTo(x + Math.cos(a) * (r + 6), y + Math.sin(a) * (r + 6)); g.stroke(); }
      }
      if (R(820) > 0.72) {
        const x = R(821) * CHUNK, y = R(822) * CHUNK;
        g.fillStyle = '#3a2a18'; g.fillRect(x - 2, y - 14, 4, 14);
        g.fillStyle = '#ffcf7a'; g.beginPath(); g.arc(x, y - 16, 4, 0, TAU); g.fill();
        lights.push({ x: x0 + x, y: y0 + y - 16, r: 110, col: '#ffb347', i: 0.7, flicker: true });
      }
      for (let i = 0; i < 3; i++) crack(R(i + 850) * CHUNK, R(i + 860) * CHUNK, 50, 'rgba(15,10,5,0.5)', 1.4);
    } else if (feat === 'eclipse') {
      for (let i = 0; i < 6; i++) stone(R(i + 100) * CHUNK, R(i + 150) * CHUNK, 4 + R(i + 120) * 8, 2 + R(i + 130) * 4, '#2a2238');
      const nc = 1 + Math.floor(R(900) * 3);
      for (let i = 0; i < nc; i++) {
        const x = R(i + 901) * CHUNK, y = R(i + 911) * CHUNK;
        crack(x, y, 60, 'rgba(179,123,255,0.65)', 1.5);
        if (R(i + 921) > 0.6) lights.push({ x: x0 + x, y: y0 + y, r: 80, col: '#9a5cff', i: 0.55 });
      }
      for (let i = 0; i < 12; i++) { const x = R(i + 950) * CHUNK, y = R(i + 960) * CHUNK; g.fillStyle = 'rgba(200,170,255,0.08)'; g.fillRect(x, y, 2, 2); }
    }
    // 4. world edge: fade into void + thorns
    const edge0 = WORLD_R - 140;
    const far = Math.hypot(Math.max(Math.abs(x0), Math.abs(x0 + CHUNK)), Math.max(Math.abs(y0), Math.abs(y0 + CHUNK)));
    if (far > edge0) {
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.scale(res, res);
      g.translate(-x0, -y0);
      const gr = g.createRadialGradient(0, 0, edge0, 0, 0, WORLD_R + 60);
      gr.addColorStop(0, 'rgba(4,3,8,0)'); gr.addColorStop(0.55, 'rgba(4,3,8,0.75)'); gr.addColorStop(1, 'rgba(2,1,4,1)');
      g.fillStyle = gr; g.fillRect(x0, y0, CHUNK, CHUNK);
      g.fillStyle = 'rgba(2,1,4,1)';
      g.beginPath(); g.rect(x0, y0, CHUNK, CHUNK); g.arc(0, 0, WORLD_R + 60, 0, TAU, true); g.fill('evenodd');
      // thorns along the edge
      g.strokeStyle = '#0b0710'; g.lineCap = 'round';
      for (let a = 0; a < TAU; a += 0.012) {
        const px = Math.cos(a) * (WORLD_R + 10), py = Math.sin(a) * (WORLD_R + 10);
        if (px < x0 - 60 || px > x0 + CHUNK + 60 || py < y0 - 60 || py > y0 + CHUNK + 60) continue;
        const h = hash2(Math.floor(a * 1000), 3, seed);
        const len = 30 + h * 70, ang = a + Math.PI + (h - 0.5) * 1.2;
        g.lineWidth = 3 + h * 4;
        g.beginPath(); g.moveTo(px, py); g.quadraticCurveTo(px + Math.cos(ang + 0.4) * len * 0.5, py + Math.sin(ang + 0.4) * len * 0.5, px + Math.cos(ang) * len, py + Math.sin(ang) * len); g.stroke();
      }
    }
    return { c, lights };
  }
}
