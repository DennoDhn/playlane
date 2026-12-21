import { tr, T } from '../core/i18n.js';
import { iconURL } from '../render/icons.js';
import { GLYPHS, SIGILS, TAGS } from '../data/glyphs.js';
import { RELICS } from '../data/relics.js';

export const L = (de, en) => tr(T(de, en));
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export function el(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function glyphIcon(id, evo = false, size = 112, dim = false) {
  const g = GLYPHS[id];
  return iconURL(g.icon, TAGS[g.tag].color, 'circle', size, { evo, dim });
}
export function sigilIcon(id, size = 112, dim = false) { return iconURL(SIGILS[id].icon, '#e8b766', 'diamond', size, { dim }); }
export function relicIcon(id, size = 112, dim = false) {
  const r = RELICS[id];
  if (!r) return iconURL('heal', '#8ee59a', 'hex', size);
  return iconURL(r.icon === 'thorn' ? 'thorn' : r.icon, r.col, 'hex', size, { dim });
}
export function uiIcon(sym, col = '#e8b766', size = 64) { return iconURL(sym, col, 'none', size); }

export const SVG = {
  pause: '<svg viewBox="0 0 24 24"><path d="M8 5v14M16 5v14"/></svg>',
  back: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
  dash: '<svg viewBox="0 0 24 24"><path d="M4 12h10M10 6l6 6-6 6M18 6v12"/></svg>',
  gear: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3.2"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/></svg>',
  close: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  sound: '<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4zM17 8c2 2 2 6 0 8"/></svg>',
};

export function haptic(ms = 12) {
  try { if (window.__settings?.haptics && navigator.vibrate) navigator.vibrate(ms); } catch {}
}
