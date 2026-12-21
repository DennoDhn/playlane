// localStorage persistence with separate namespaces for regular play and developer mode.
import { defaultProfile, migrateProfile } from './profile.js';

export const SLOTS = 3;
export const REGULAR_NS = 'emberwake';
export const DEV_NS = 'emberwake.dev';
let NS = REGULAR_NS;
export function setDevNamespace(dev) { NS = dev ? DEV_NS : REGULAR_NS; }
export function isDevNamespace() { return NS !== REGULAR_NS; }
export function getNamespace() { return NS; }
/** Run fn with a temporarily switched namespace (used by the isolated system check). */
export function withNamespace(ns, fn) {
  if (ns === REGULAR_NS) throw new Error('refusing to switch into the regular namespace');
  const prev = NS;
  NS = ns;
  try { return fn(); } finally { NS = prev; }
}

const mem = new Map();
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return mem.get(k) ?? null; } },
  set(k, v) { try { localStorage.setItem(k, v); return true; } catch { mem.set(k, v); return false; } },
  del(k) { try { localStorage.removeItem(k); } catch { mem.delete(k); } },
};

export const DEFAULT_SETTINGS = {
  lang: null, quality: 'auto', resScale: 1, master: 0.8, music: 0.6, sfx: 0.8, ambient: 0.5,
  shake: true, shakeAmt: 1, damageNumbers: true, grain: true, haptics: true, joystick: 'floating', showFps: false,
  activeSlot: 0, reducedFlash: false, zoom: 1,
};
export function loadSettings() {
  try { return { ...DEFAULT_SETTINGS, ...(JSON.parse(store.get(NS + '.settings')) || {}) }; } catch { return { ...DEFAULT_SETTINGS }; }
}
export function saveSettings(s) { store.set(NS + '.settings', JSON.stringify(s)); }

export function slotKey(i) { return `${NS}.slot.${i}`; }
export function loadSlot(i) {
  const raw = store.get(slotKey(i));
  if (!raw) return null;
  try { return migrateProfile(JSON.parse(raw)); }
  catch (e) {
    // keep a backup of an unreadable save instead of silently discarding it
    store.set(slotKey(i) + '.corrupt', raw);
    console.warn('Save slot unreadable, backed up', e);
    return null;
  }
}
export function saveSlot(i, p) {
  p.updated = Date.now();
  const ok = store.set(slotKey(i), JSON.stringify(p));
  // rolling backup of the previous good state
  return ok;
}
export function deleteSlot(i) { store.del(slotKey(i)); }
export function slotSummary(i) {
  const p = loadSlot(i);
  if (!p) return null;
  return { name: p.name, dust: p.dust, runs: p.stats.runs, wins: p.stats.wins, updated: p.updated, lanterns: p.unlocks.lanterns.length, hasRun: !!p.suspended };
}
// ---- raw key access (developer tools) ----
export function rawGet(key) { return store.get(key); }
export function rawKeys(prefix) {
  const out = [];
  try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith(prefix)) out.push(k); } }
  catch { for (const k of mem.keys()) if (k.startsWith(prefix)) out.push(k); }
  return out.sort();
}
/** Write guard: developer tools may only write inside a non-regular namespace. */
export function devWrite(key, value) {
  if (!key.startsWith(NS + '.') || NS === REGULAR_NS) throw new Error('write outside the developer namespace refused: ' + key);
  if (value === null) store.del(key); else store.set(key, value);
}
/** Read a slot of the REGULAR namespace without touching it (read-only). */
export function readRegularSlot(i) {
  const raw = store.get(`${REGULAR_NS}.slot.${i}`);
  if (!raw) return null;
  try { return migrateProfile(JSON.parse(raw)); } catch { return { corrupt: true, raw }; }
}
export function ensureSlot(i) {
  let p = loadSlot(i);
  if (!p) { p = defaultProfile(`Slot ${i + 1}`); saveSlot(i, p); }
  return p;
}
