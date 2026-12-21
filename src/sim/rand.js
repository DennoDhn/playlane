// RNG helpers that keep their state inside the (serializable) game state.
export function rnd(s) {
  let t = (s.rng = (s.rng + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export const rrange = (s, a, b) => a + (b - a) * rnd(s);
export const rint = (s, a, b) => a + Math.floor(rnd(s) * (b - a + 1));
export const rchance = (s, p) => rnd(s) < p;
export const rpick = (s, arr) => arr[Math.floor(rnd(s) * arr.length)];
export function rweighted(s, entries) {
  // entries: [[item, weight], ...]
  let total = 0;
  for (const e of entries) total += Math.max(0, e[1]);
  if (total <= 0) return entries[0]?.[0];
  let r = rnd(s) * total;
  for (const e of entries) { r -= Math.max(0, e[1]); if (r <= 0) return e[0]; }
  return entries[entries.length - 1][0];
}
export function rshuffle(s, arr) {
  for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(rnd(s) * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; }
  return arr;
}
