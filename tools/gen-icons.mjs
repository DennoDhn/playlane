// Renders assets/icons/icon.svg into the PNG sizes needed for the PWA manifest and iOS.
// Usage: node tools/gen-icons.mjs   (needs Playwright + Chromium)
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let chromium;
try { ({ chromium } = await import('playwright')); } catch { ({ chromium } = await import('/opt/node22/lib/node_modules/playwright/index.mjs')); }
const svg = readFileSync(path.join(root, 'assets/icons/icon.svg'), 'utf8');
const b = await chromium.launch();
const p = await b.newPage();
const out = [
  ['icon-192.png', 192, 1], ['icon-512.png', 512, 1], ['apple-touch-icon.png', 180, 1],
  ['icon-maskable-512.png', 512, 0.78], ['favicon-32.png', 32, 1],
];
for (const [name, size, inner] of out) {
  await p.setViewportSize({ width: size, height: size });
  await p.setContent(`<html><body style="margin:0;background:#07060c;display:grid;place-items:center;width:${size}px;height:${size}px">
    <div style="width:${size * inner}px;height:${size * inner}px">${svg.replace('<svg ', `<svg width="${size * inner}" height="${size * inner}" `)}</div></body></html>`);
  await p.screenshot({ path: path.join(root, 'assets/icons', name), omitBackground: false });
  console.log('wrote', name);
}
await b.close();
