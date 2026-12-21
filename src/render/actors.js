// Hand-built procedural drawings for unique actors: the lantern bearer, wardens, braziers, events, pickups.
import { TAU, rgba, mixHex } from '../core/math.js';
import { glowSprite } from './sprites.js';
import { LANTERNS } from '../data/lanterns.js';

export function lanternLayout(p, t) {
  const side = p.fx >= 0 ? 1 : -1;
  const bob = Math.sin(t * 3.1) * 2;
  const swing = Math.sin(t * 2.3) * 0.25 + (p.vx || 0) * -0.0012;
  const lx = p.x + side * 15 + Math.sin(swing) * 6;
  const ly = p.y - 10 + bob * 0.5 + Math.abs(Math.cos(swing)) * 4;
  return { side, bob, lx, ly, swing };
}

export function drawPlayer(g, s, t, hurt) {
  const p = s.p;
  const L = LANTERNS[s.lantern];
  const col = L.col;
  const { side, bob, lx, ly } = lanternLayout(p, t);
  const x = p.x, y = p.y + bob;
  // cloak
  const sway = Math.sin(t * 2.4) * 2 + (p.vx || 0) * -0.02;
  g.save();
  g.translate(x, y);
  g.scale(1.2, 1.2);
  const body = hurt ? '#ffffff' : '#34304d';
  const gr = g.createLinearGradient(-14 * side, 0, 14 * side, 0);
  gr.addColorStop(0, hurt ? '#fff' : '#1c1a2c');
  gr.addColorStop(0.6, body);
  gr.addColorStop(1, hurt ? '#fff' : mixHex('#4a4468', col, 0.5));
  g.fillStyle = gr;
  g.beginPath();
  g.moveTo(0, -24);
  g.bezierCurveTo(13, -22, 14, -6, 13 + sway * 0.3, 10);
  g.quadraticCurveTo(7 + sway, 14, 3 + sway, 11);
  g.quadraticCurveTo(0 + sway, 15, -3 + sway, 11);
  g.quadraticCurveTo(-7 + sway, 14, -13 + sway * 0.3, 10);
  g.bezierCurveTo(-14, -6, -13, -22, 0, -24);
  g.fill();
  // character accents
  g.lineWidth = 1.4;
  switch (s.lantern) {
    case 'cinder':
      g.fillStyle = '#ff6a3d';
      for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(-6 + i * 6, -22); g.quadraticCurveTo(-4 + i * 6 + Math.sin(t * 8 + i) * 2, -32, -2 + i * 6, -22); g.fill(); }
      break;
    case 'rime':
      g.fillStyle = '#bff0ff';
      for (let i = -2; i <= 2; i++) { g.beginPath(); g.moveTo(i * 4 - 2, -22); g.lineTo(i * 4, -29 - (2 - Math.abs(i)) * 3); g.lineTo(i * 4 + 2, -22); g.fill(); }
      break;
    case 'tinker':
      g.strokeStyle = '#c9a35a'; g.beginPath(); g.moveTo(4, -23); g.lineTo(8, -33); g.stroke();
      g.fillStyle = '#b49cff'; g.beginPath(); g.arc(8, -34, 2.5, 0, TAU); g.fill();
      g.fillStyle = '#c9a35a'; g.fillRect(-9, -16, 18, 3);
      break;
    case 'bramble':
      g.fillStyle = '#3f7a47';
      for (let i = 0; i < 5; i++) { const a = -2.6 + i * 0.55; g.beginPath(); g.ellipse(Math.cos(a) * 13, -8 + Math.sin(a) * 13, 5, 2.5, a, 0, TAU); g.fill(); }
      break;
    case 'prism':
      g.fillStyle = 'rgba(255,241,168,0.8)';
      g.beginPath(); g.moveTo(0, -31); g.lineTo(5, -24); g.lineTo(0, -20); g.lineTo(-5, -24); g.fill();
      break;
    case 'moth':
      g.fillStyle = 'rgba(216,201,255,0.55)';
      for (const sd of [-1, 1]) { g.beginPath(); g.ellipse(sd * 15, -12, 9, 13 + Math.sin(t * 9) * 2, sd * 0.5, 0, TAU); g.fill(); }
      break;
    case 'bell':
      g.strokeStyle = '#9ff0ff'; g.beginPath(); g.arc(0, -10, 15, Math.PI * 1.15, Math.PI * 1.85); g.stroke();
      break;
    case 'hollow':
      g.strokeStyle = '#b37bff'; g.lineWidth = 2; g.beginPath(); g.ellipse(0, -30, 9, 3, 0, 0, TAU); g.stroke();
      break;
  }
  // hood opening
  g.fillStyle = '#05040a';
  g.beginPath(); g.ellipse(side * 2, -12, 7.5, 6.5, 0, 0, TAU); g.fill();
  g.restore();
  // arm + lantern
  g.strokeStyle = '#141322'; g.lineWidth = 3; g.lineCap = 'round';
  g.beginPath(); g.moveTo(x + side * 8, y - 6); g.quadraticCurveTo(x + side * 14, y - 2, lx, ly - 9); g.stroke();
  g.strokeStyle = '#3a3346'; g.lineWidth = 1.2;
  g.beginPath(); g.moveTo(lx, ly - 9); g.lineTo(lx, ly - 6); g.stroke();
  g.fillStyle = '#2b2533';
  g.fillRect(lx - 5, ly - 6, 10, 2.5);
  g.fillRect(lx - 5, ly + 6, 10, 2.5);
  g.fillStyle = rgba(col, 0.55);
  g.fillRect(lx - 4, ly - 3.5, 8, 9.5);
  g.strokeStyle = '#2b2533'; g.lineWidth = 1;
  g.beginPath(); g.moveTo(lx - 4, ly - 3.5); g.lineTo(lx - 4, ly + 6); g.moveTo(lx + 4, ly - 3.5); g.lineTo(lx + 4, ly + 6); g.stroke();
}

export function drawPlayerEmissive(g, s, t) {
  const p = s.p, col = LANTERNS[s.lantern].col;
  const { side, bob, lx, ly } = lanternLayout(p, t);
  const fl = 1 + Math.sin(t * 17) * 0.08 + Math.sin(t * 7.3) * 0.06;
  const hp = p.hp / s.S.maxHp;
  const k = hp < 0.3 ? 0.6 + 0.4 * Math.abs(Math.sin(t * 6)) : 1;
  g.globalAlpha = 0.9 * k;
  let sz = 34 * fl;
  g.drawImage(glowSprite(col), lx - sz, ly + 1 - sz, sz * 2, sz * 2);
  g.globalAlpha = 1;
  sz = 9 * fl;
  g.drawImage(glowSprite('#fff4d6'), lx - sz, ly + 1 - sz, sz * 2, sz * 2);
  // eyes
  const ex = p.x + side * 2, ey = p.y + bob - 13;
  const blink = Math.sin(t * 0.9) > 0.985 ? 0.2 : 1;
  for (const d of [-2.8, 2.8]) {
    g.globalAlpha = blink;
    g.drawImage(glowSprite(col), ex + d - 4, ey - 4, 8, 8);
  }
  g.globalAlpha = 1;
}

// ---------- wardens ----------
export function drawBoss(g, e, t, white) {
  const R = e.r;
  g.save();
  g.translate(e.x, e.y);
  const bob = Math.sin(t * 1.6) * 3;
  g.translate(0, bob);
  const ink = white ? '#ffffff' : '#0a0810';
  switch (e.bossId) {
    case 'stag': {
      // body
      g.fillStyle = ink;
      g.beginPath(); g.ellipse(0, R * 0.25, R * 0.85, R * 0.62, 0, 0, TAU); g.fill();
      g.strokeStyle = white ? '#fff' : '#3a1a10'; g.lineWidth = 2; g.stroke();
      // legs
      for (const sx of [-0.55, -0.2, 0.2, 0.55]) { g.fillRect(sx * R - 3, R * 0.6, 6, R * 0.55 + Math.sin(t * 6 + sx * 9) * 3); }
      // neck & head
      g.beginPath(); g.moveTo(-R * 0.25, -R * 0.05); g.quadraticCurveTo(0, -R * 0.9, R * 0.25, -R * 0.05); g.fill();
      g.beginPath(); g.ellipse(0, -R * 0.8, R * 0.26, R * 0.38, 0, 0, TAU); g.fill();
      // antlers
      g.strokeStyle = white ? '#fff' : '#2a1610'; g.lineCap = 'round';
      const antler = (sd) => {
        const tree = (x, y, a, len, w, d) => {
          if (d > 3) return;
          const x2 = x + Math.cos(a) * len, y2 = y + Math.sin(a) * len;
          g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.lineTo(x2, y2); g.stroke();
          tree(x2, y2, a - sd * 0.5, len * 0.7, w * 0.7, d + 1);
          tree(x2, y2, a + sd * 0.35, len * 0.6, w * 0.65, d + 1);
        };
        tree(sd * R * 0.15, -R * 1.05, -Math.PI / 2 + sd * 0.6, R * 0.55, 5, 0);
      };
      antler(-1); antler(1);
      // ember cracks
      g.strokeStyle = white ? '#fff' : '#ff6a2a'; g.lineWidth = 1.5;
      for (let i = 0; i < 5; i++) { g.beginPath(); const a = i * 1.2; g.moveTo(Math.cos(a) * R * 0.2, R * 0.25 + Math.sin(a) * R * 0.15); g.lineTo(Math.cos(a) * R * 0.6, R * 0.25 + Math.sin(a) * R * 0.4); g.stroke(); }
      break;
    }
    case 'bell': {
      g.fillStyle = white ? '#fff' : '#1c3a3e';
      g.beginPath();
      g.moveTo(-R * 0.25, -R * 1.0); g.quadraticCurveTo(0, -R * 1.15, R * 0.25, -R * 1.0);
      g.bezierCurveTo(R * 0.55, -R * 0.8, R * 0.5, R * 0.1, R * 0.95, R * 0.55);
      g.quadraticCurveTo(0, R * 0.85, -R * 0.95, R * 0.55);
      g.bezierCurveTo(-R * 0.5, R * 0.1, -R * 0.55, -R * 0.8, -R * 0.25, -R * 1.0);
      g.fill();
      if (!white) {
        g.strokeStyle = '#4a8a80'; g.lineWidth = 2;
        g.beginPath(); g.moveTo(-R * 0.6, R * 0.2); g.quadraticCurveTo(0, R * 0.4, R * 0.6, R * 0.2); g.stroke();
        g.fillStyle = 'rgba(120,200,180,0.25)';
        for (let i = 0; i < 6; i++) { g.beginPath(); g.arc(Math.sin(i * 2.1) * R * 0.4, -R * 0.4 + i * R * 0.13, 3 + (i % 3), 0, TAU); g.fill(); }
      }
      g.fillStyle = '#020608';
      g.beginPath(); g.ellipse(0, R * 0.57, R * 0.82, R * 0.2, 0, 0, TAU); g.fill();
      // dripping tendrils
      g.strokeStyle = ink; g.lineWidth = 4; g.lineCap = 'round';
      for (let i = 0; i < 7; i++) {
        const x = (i / 6 - 0.5) * R * 1.5;
        g.beginPath(); g.moveTo(x, R * 0.6);
        g.quadraticCurveTo(x + Math.sin(t * 2 + i) * 8, R * 0.95, x + Math.sin(t * 2.5 + i * 2) * 10, R * (1.1 + (i % 3) * 0.15)); g.stroke();
      }
      break;
    }
    case 'thornmother': {
      g.strokeStyle = white ? '#fff' : '#1a2a18'; g.lineCap = 'round';
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * TAU + t * 0.25 * (i % 2 ? 1 : -1);
        const len = R * (1.2 + 0.25 * Math.sin(t * 1.5 + i));
        g.lineWidth = 5;
        g.beginPath(); g.moveTo(0, 0);
        g.quadraticCurveTo(Math.cos(a + 0.5) * len * 0.6, Math.sin(a + 0.5) * len * 0.6, Math.cos(a) * len, Math.sin(a) * len); g.stroke();
        g.lineWidth = 2;
        for (let k = 1; k < 4; k++) {
          const px = Math.cos(a + 0.25) * len * k / 4, py = Math.sin(a + 0.25) * len * k / 4;
          g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(a + 1.4) * 7, py + Math.sin(a + 1.4) * 7); g.stroke();
        }
      }
      g.fillStyle = white ? '#fff' : '#132013';
      g.beginPath(); g.arc(0, 0, R * 0.8, 0, TAU); g.fill();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU + t * 0.4;
        g.fillStyle = white ? '#fff' : (i % 2 ? '#7a2a4a' : '#9a3a5a');
        g.beginPath(); g.ellipse(Math.cos(a) * R * 0.38, Math.sin(a) * R * 0.38, R * 0.32, R * 0.16, a, 0, TAU); g.fill();
      }
      g.fillStyle = white ? '#fff' : '#2a0e1a'; g.beginPath(); g.arc(0, 0, R * 0.22, 0, TAU); g.fill();
      break;
    }
    case 'orrery': {
      const ring = (rx, ry, rot, col, w) => { g.strokeStyle = white ? '#fff' : col; g.lineWidth = w; g.beginPath(); g.ellipse(0, 0, rx, ry, rot, 0, TAU); g.stroke(); };
      ring(R * 1.15, R * 0.45, t * 0.4, '#7a5226', 5);
      ring(R * 0.95, R * 0.75, -t * 0.6, '#a87a3c', 4);
      ring(R * 0.7, R * 0.3, t * 0.9 + 1, '#c9a066', 3);
      const gr = g.createRadialGradient(-R * 0.15, -R * 0.15, 0, 0, 0, R * 0.5);
      gr.addColorStop(0, white ? '#fff' : '#5a4428'); gr.addColorStop(1, white ? '#fff' : '#1a120a');
      g.fillStyle = gr; g.beginPath(); g.arc(0, 0, R * 0.5, 0, TAU); g.fill();
      for (let i = 0; i < 3; i++) {
        const a = t * (0.8 + i * 0.4) + i * 2;
        const rx = R * (0.7 + i * 0.22), ry = R * (0.3 + i * 0.2);
        g.fillStyle = white ? '#fff' : ['#3a2a18', '#2a2a3a', '#3a1a1a'][i];
        g.beginPath(); g.arc(Math.cos(a) * rx, Math.sin(a) * ry, 7 + i * 2, 0, TAU); g.fill();
      }
      break;
    }
    case 'hollowsun': {
      g.fillStyle = white ? '#fff' : '#06040b';
      g.beginPath(); g.arc(0, 0, R, 0, TAU); g.fill();
      g.strokeStyle = white ? '#fff' : '#2a1a40'; g.lineWidth = 3;
      g.beginPath(); g.arc(0, 0, R * 0.65, 0, TAU); g.stroke();
      g.fillStyle = white ? '#fff' : '#000000';
      g.beginPath(); g.arc(0, 0, R * 0.42, 0, TAU); g.fill();
      break;
    }
  }
  g.restore();
}

export function drawBossEmissive(g, e, t) {
  const R = e.r;
  const glow = (x, y, s, col, a = 1) => { g.globalAlpha = a; g.drawImage(glowSprite(col), x - s, y - s, s * 2, s * 2); g.globalAlpha = 1; };
  const bob = Math.sin(t * 1.6) * 3;
  const x = e.x, y = e.y + bob;
  switch (e.bossId) {
    case 'stag':
      glow(x - R * 0.1, y - R * 0.85, 8, '#ff5a2a'); glow(x + R * 0.1, y - R * 0.85, 8, '#ff5a2a');
      for (let i = 0; i < 8; i++) { const sd = i < 4 ? -1 : 1, k = i % 4; glow(x + sd * R * (0.4 + k * 0.18), y - R * (1.4 + (k % 2) * 0.3) - k * 4, 9 + Math.sin(t * 8 + i) * 2, '#ff8a3d', 0.9); }
      glow(x, y + R * 0.25, R * 0.9, '#ff5a2a', 0.25);
      break;
    case 'bell':
      glow(x, y + R * 0.55, R * 0.9, '#5fe0ff', 0.55 + 0.2 * Math.sin(t * 3));
      glow(x - R * 0.15, y - R * 0.3, 7, '#bff8ff'); glow(x + R * 0.15, y - R * 0.3, 7, '#bff8ff');
      break;
    case 'thornmother':
      glow(x, y, R * 0.45, '#ff6aa0', 0.7 + 0.2 * Math.sin(t * 2.5));
      glow(x, y, 10, '#ffffff', 0.9);
      break;
    case 'orrery':
      glow(x, y, R * 0.7, '#ffb347', 0.6 + 0.25 * Math.sin(t * 4));
      for (let i = 0; i < 3; i++) { const a = t * (0.8 + i * 0.4) + i * 2; glow(x + Math.cos(a) * R * (0.7 + i * 0.22), y + Math.sin(a) * R * (0.3 + i * 0.2), 10, '#ffcf7a', 0.8); }
      break;
    case 'hollowsun': {
      g.save(); g.translate(x, y);
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * TAU + t * 0.3;
        const len = R * (1.5 + 0.35 * Math.sin(t * 2 + i * 1.3));
        const gr = g.createLinearGradient(Math.cos(a) * R, Math.sin(a) * R, Math.cos(a) * len, Math.sin(a) * len);
        gr.addColorStop(0, 'rgba(179,123,255,0.8)'); gr.addColorStop(1, 'rgba(179,123,255,0)');
        g.strokeStyle = gr; g.lineWidth = 6;
        g.beginPath(); g.moveTo(Math.cos(a) * R, Math.sin(a) * R); g.lineTo(Math.cos(a) * len, Math.sin(a) * len); g.stroke();
      }
      g.restore();
      glow(x, y, R * 1.25, '#b37bff', 0.45);
      g.globalAlpha = 0.9; g.strokeStyle = '#e8d4ff'; g.lineWidth = 2;
      g.beginPath(); g.arc(x, y, R * 0.42, 0, TAU); g.stroke(); g.globalAlpha = 1;
      break;
    }
  }
}

// ---------- braziers ----------
export function drawBrazier(g, b, t) {
  const x = b.x, y = b.y;
  g.fillStyle = 'rgba(0,0,0,0.35)'; g.beginPath(); g.ellipse(x + 4, y + 6, 34, 12, 0, 0, TAU); g.fill();
  // steps
  g.fillStyle = '#2c2a30'; g.beginPath(); g.ellipse(x, y + 2, 36, 13, 0, 0, TAU); g.fill();
  g.fillStyle = '#3a3740'; g.beginPath(); g.ellipse(x, y - 2, 30, 10, 0, 0, TAU); g.fill();
  // column
  const gr = g.createLinearGradient(x - 10, 0, x + 10, 0);
  gr.addColorStop(0, '#24222a'); gr.addColorStop(0.5, '#5a5560'); gr.addColorStop(1, '#1d1b22');
  g.fillStyle = gr; g.fillRect(x - 9, y - 34, 18, 32);
  // bowl
  g.fillStyle = '#1e1c22';
  g.beginPath(); g.moveTo(x - 26, y - 40); g.quadraticCurveTo(x, y - 18, x + 26, y - 40); g.closePath(); g.fill();
  g.fillStyle = b.lit ? '#3a1a0c' : '#141218'; g.beginPath(); g.ellipse(x, y - 40, 26, 7, 0, 0, TAU); g.fill();
  g.strokeStyle = '#6a6070'; g.lineWidth = 1.5; g.stroke();
  // rune ring on the ground
  g.strokeStyle = b.lit ? 'rgba(255,170,90,0.55)' : 'rgba(160,170,220,0.25)'; g.lineWidth = 1.5;
  g.beginPath(); g.ellipse(x, y + 2, 92, 34, 0, 0, TAU); g.stroke();
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU + (b.lit ? t * 0.1 : 0);
    const rx = x + Math.cos(a) * 92, ry = y + 2 + Math.sin(a) * 34;
    g.fillStyle = b.lit ? 'rgba(255,170,90,0.7)' : 'rgba(160,170,220,0.35)'; g.fillRect(rx - 1.5, ry - 1.5, 3, 3);
  }
}
export function drawBrazierEmissive(g, b, t, prog) {
  const x = b.x, y = b.y - 42;
  if (b.lit) {
    for (let i = 0; i < 5; i++) {
      const s = 26 + Math.sin(t * 9 + i * 1.7) * 6 - i * 3;
      g.globalAlpha = 0.8;
      g.drawImage(glowSprite(i < 2 ? '#ff6a2a' : '#ffb347'), x - s + Math.sin(t * 5 + i) * 4, y - s - i * 7, s * 2, s * 2);
    }
    g.globalAlpha = 1;
    g.drawImage(glowSprite('#fff2c8'), x - 12, y - 16, 24, 24);
  } else {
    const s = 10 + Math.sin(t * 3) * 2;
    g.globalAlpha = 0.6; g.drawImage(glowSprite('#7f8cff'), x - s, y - s, s * 2, s * 2); g.globalAlpha = 1;
    if (prog > 0) {
      g.strokeStyle = '#ffcf6b'; g.lineWidth = 4; g.lineCap = 'round';
      g.beginPath(); g.ellipse(b.x, b.y + 2, 92, 34, 0, -Math.PI / 2, -Math.PI / 2 + prog * TAU); g.stroke();
      const s2 = 14 + prog * 24;
      g.globalAlpha = 0.5 + prog * 0.5; g.drawImage(glowSprite('#ff8a3d'), x - s2, y - s2, s2 * 2, s2 * 2); g.globalAlpha = 1;
    }
  }
}

// ---------- map events ----------
export function drawEvent(g, ev, t, s) {
  const x = ev.x, y = ev.y;
  g.fillStyle = 'rgba(0,0,0,0.32)'; g.beginPath(); g.ellipse(x + 3, y + 4, 26, 9, 0, 0, TAU); g.fill();
  switch (ev.kind) {
    case 'merchant': {
      const fl = Math.sin(t * 2.2) * 0.25;
      g.fillStyle = 'rgba(216,201,255,0.85)';
      for (const sd of [-1, 1]) { g.beginPath(); g.ellipse(x + sd * 18, y - 26, 16, 22 + fl * 8, sd * (0.6 + fl), 0, TAU); g.fill(); }
      g.fillStyle = '#4a3f66';
      for (const sd of [-1, 1]) { g.beginPath(); g.ellipse(x + sd * 18, y - 26, 8, 12, sd * (0.6 + fl), 0, TAU); g.fill(); }
      g.fillStyle = '#2a2236'; g.beginPath(); g.ellipse(x, y - 22, 9, 22, 0, 0, TAU); g.fill();
      g.fillStyle = '#e6dcff'; g.beginPath(); g.arc(x, y - 44, 8, 0, TAU); g.fill();
      g.strokeStyle = '#e6dcff'; g.lineWidth = 1.2;
      g.beginPath(); g.moveTo(x - 3, y - 50); g.quadraticCurveTo(x - 10, y - 62, x - 14, y - 58); g.moveTo(x + 3, y - 50); g.quadraticCurveTo(x + 10, y - 62, x + 14, y - 58); g.stroke();
      // backpack of lanterns
      g.fillStyle = '#3a2a1a'; g.fillRect(x - 12, y - 18, 24, 16);
      break;
    }
    case 'shrine': {
      g.fillStyle = '#2a2328'; g.fillRect(x - 22, y - 10, 44, 12);
      g.fillStyle = '#3a3036'; g.fillRect(x - 16, y - 46, 32, 38);
      g.fillStyle = '#4a3c44'; g.fillRect(x - 20, y - 50, 40, 6);
      g.strokeStyle = ev.done ? '#444' : '#ff4a5a'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(x, y - 40); g.lineTo(x - 7, y - 26); g.lineTo(x + 7, y - 26); g.closePath(); g.moveTo(x, y - 22); g.lineTo(x, y - 14); g.stroke();
      break;
    }
    case 'cage': {
      const L = LANTERNS[ev.lantern];
      if (!ev.done) {
        g.fillStyle = '#1d1b22'; g.beginPath(); g.ellipse(x, y, 24, 8, 0, 0, TAU); g.fill();
        g.fillStyle = L ? L.col : '#fff'; g.globalAlpha = 0.9;
        g.beginPath(); g.ellipse(x, y - 18 + Math.sin(t * 3) * 2, 7, 11, 0, 0, TAU); g.fill(); g.globalAlpha = 1;
        g.strokeStyle = '#5a5866'; g.lineWidth = 2.5;
        for (let i = -3; i <= 3; i++) { g.beginPath(); g.moveTo(x + i * 6.5, y); g.lineTo(x + i * 6.5 * 0.85, y - 46); g.stroke(); }
        g.beginPath(); g.ellipse(x, y - 46, 18, 5, 0, 0, TAU); g.stroke();
        g.beginPath(); g.moveTo(x, y - 51); g.lineTo(x, y - 60); g.stroke();
      }
      break;
    }
    case 'bell': {
      g.fillStyle = ev.rung ? '#5aa89a' : '#3a5a54';
      g.beginPath(); g.moveTo(x - 6, y - 30); g.quadraticCurveTo(x - 12, y - 10, x - 20, y); g.lineTo(x + 20, y); g.quadraticCurveTo(x + 12, y - 10, x + 6, y - 30); g.closePath(); g.fill();
      g.fillStyle = 'rgba(6,18,26,0.7)'; g.beginPath(); g.ellipse(x, y + 2, 30, 9, 0, 0, TAU); g.fill();
      break;
    }
    case 'moonwell': {
      g.fillStyle = '#35333c'; g.beginPath(); g.ellipse(x, y, 40, 16, 0, 0, TAU); g.fill();
      g.fillStyle = ev.done ? '#1a1a24' : '#9fb8ff'; g.beginPath(); g.ellipse(x, y - 2, 30, 11, 0, 0, TAU); g.fill();
      break;
    }
  }
}
export function drawEventEmissive(g, ev, t) {
  const x = ev.x, y = ev.y;
  const glow = (gx, gy, sz, col, a = 1) => { g.globalAlpha = a; g.drawImage(glowSprite(col), gx - sz, gy - sz, sz * 2, sz * 2); g.globalAlpha = 1; };
  switch (ev.kind) {
    case 'merchant':
      for (let i = 0; i < 3; i++) glow(x - 8 + i * 8, y - 12 + Math.sin(t * 2 + i) * 2, 9, ['#ffcf6b', '#8fd8ff', '#c59bff'][i], 0.9);
      glow(x - 3, y - 45, 4, '#ffffff'); glow(x + 3, y - 45, 4, '#ffffff');
      break;
    case 'shrine': if (!ev.done) glow(x, y - 30, 26 + Math.sin(t * 3) * 4, '#ff3d5a', 0.7); break;
    case 'cage': if (!ev.done) glow(x, y - 18, 22, LANTERNS[ev.lantern]?.col || '#fff', 0.8); break;
    case 'bell': if (ev.rung) glow(x, y - 14, 26, '#9ff0ff', 0.6); else if (Math.sin(t * 1.3 + x) > 0.96) glow(x + 4, y - 20, 5, '#bff8ff', 0.8); break;
    case 'moonwell': if (!ev.done) { glow(x, y - 2, 40, '#9fb8ff', 0.5 + Math.sin(t * 2) * 0.15); glow(x, y - 30 - Math.sin(t) * 6, 6, '#ffffff', 0.7); } break;
  }
}

export function drawChest(g, q, t) {
  const big = q.kind === 'bigchest';
  const k = big ? 1.5 : 1;
  const x = q.x, y = q.y + Math.sin(t * 3 + q.id) * 1.5;
  g.fillStyle = 'rgba(0,0,0,0.35)'; g.beginPath(); g.ellipse(x + 3, q.y + 6 * k, 18 * k, 6 * k, 0, 0, TAU); g.fill();
  g.fillStyle = big ? '#6a4a1a' : '#4a2f1a'; g.fillRect(x - 14 * k, y - 10 * k, 28 * k, 16 * k);
  g.fillStyle = big ? '#8a6424' : '#5e3c20';
  g.beginPath(); g.moveTo(x - 14 * k, y - 10 * k); g.quadraticCurveTo(x, y - 22 * k, x + 14 * k, y - 10 * k); g.fill();
  g.fillStyle = '#e0b860'; g.fillRect(x - 14 * k, y - 4 * k, 28 * k, 2.5 * k); g.fillRect(x - 2.5 * k, y - 8 * k, 5 * k, 8 * k);
}
