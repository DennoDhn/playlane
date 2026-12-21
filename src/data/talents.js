import { T } from '../core/i18n.js';
// The Constellation: meta progression. Positions in a 1000×1000 star chart.
// cost(rank) = base * (1 + rank * growth)
export const CONSTELLATIONS = {
  kiln:    { name: T('Der Brennofen', 'The Kiln'), col: '#ff8a3d' },
  bulwark: { name: T('Das Bollwerk', 'The Bulwark'), col: '#8fd8ff' },
  moth:    { name: T('Die Motte', 'The Moth'), col: '#d8c9ff' },
  coin:    { name: T('Die Münze', 'The Coin'), col: '#ffd34d' },
};
export const TALENTS = {
  heart:     { c: null, x: 500, y: 500, req: [], max: 1, base: 0, mods: { maxHp: 5 }, name: T('Herzflamme', 'Heartflame'), desc: T('Der Ursprung. +5 Flamme.', 'The origin. +5 flame.') },
  // Kiln – offense (upper left)
  k_might:  { c: 'kiln', x: 390, y: 400, req: ['heart'], max: 5, base: 8, mods: { might: 0.04 }, name: T('Glut', 'Ember'), desc: T('+4% Schaden pro Rang', '+4% damage per rank') },
  k_crit:   { c: 'kiln', x: 290, y: 330, req: ['k_might'], max: 5, base: 12, mods: { crit: 0.02, critMult: 0.05 }, name: T('Funkenflug', 'Sparkflight'), desc: T('+2% krit. Chance, +5% krit. Schaden', '+2% crit chance, +5% crit damage') },
  k_area:   { c: 'kiln', x: 380, y: 270, req: ['k_might'], max: 5, base: 12, mods: { area: 0.04 }, name: T('Weite Glut', 'Wide Ember'), desc: T('+4% Fläche pro Rang', '+4% area per rank') },
  k_cdr:    { c: 'kiln', x: 250, y: 220, req: ['k_crit', 'k_area'], max: 5, base: 18, mods: { cdr: 0.03 }, name: T('Blasebalg', 'Bellows'), desc: T('−3% Abklingzeit pro Rang', '−3% cooldown per rank') },
  k_amount: { c: 'kiln', x: 170, y: 120, req: ['k_cdr'], max: 1, base: 220, mods: { amount: 1 }, name: T('Zweiter Docht', 'Second Wick'), desc: T('+1 Geschoss für alle Glyphen', '+1 projectile for all glyphs') },
  k_elite:  { c: 'kiln', x: 140, y: 290, req: ['k_crit'], max: 3, base: 20, mods: { eliteDmg: 0.08 }, name: T('Jägerfeuer', "Hunter's Fire"), desc: T('+8% Schaden gegen Eliten & Wächter', '+8% damage vs elites & wardens') },
  // Bulwark – defense (lower left)
  b_hp:     { c: 'bulwark', x: 390, y: 600, req: ['heart'], max: 5, base: 8, mods: { maxHp: 8 }, name: T('Dickes Wachs', 'Thick Wax'), desc: T('+8 max. Flamme pro Rang', '+8 max flame per rank') },
  b_armor:  { c: 'bulwark', x: 290, y: 680, req: ['b_hp'], max: 3, base: 16, mods: { armor: 1 }, name: T('Messingglas', 'Brass Glass'), desc: T('+1 Rüstung pro Rang', '+1 armor per rank') },
  b_regen:  { c: 'bulwark', x: 380, y: 740, req: ['b_hp'], max: 5, base: 12, mods: { regen: 0.15 }, name: T('Stille Glut', 'Quiet Ember'), desc: T('+0,15 Regeneration pro Rang', '+0.15 regeneration per rank') },
  b_rest:   { c: 'bulwark', x: 250, y: 790, req: ['b_armor', 'b_regen'], max: 3, base: 18, mods: { restHeal: 0.1 }, name: T('Rast am Riss', 'Rest at the Rift'), desc: T('Zwischen Gebieten +10% Heilung', '+10% healing between regions') },
  b_revive: { c: 'bulwark', x: 170, y: 880, req: ['b_rest'], max: 1, base: 260, mods: { revives: 1 }, name: T('Zweite Flamme', 'Second Flame'), desc: T('Einmal pro Reise wiederbeleben', 'Revive once per journey') },
  b_iframe: { c: 'bulwark', x: 140, y: 710, req: ['b_armor'], max: 3, base: 20, mods: { iframes: 0.08 }, name: T('Flackern', 'Flicker'), desc: T('Längere Unverwundbarkeit nach Treffern', 'Longer invulnerability after hits') },
  // Moth – mobility & light (upper right)
  m_speed:  { c: 'moth', x: 610, y: 400, req: ['heart'], max: 5, base: 8, mods: { speed: 0.03 }, name: T('Leichter Schritt', 'Light Step'), desc: T('+3% Tempo pro Rang', '+3% speed per rank') },
  m_light:  { c: 'moth', x: 710, y: 330, req: ['m_speed'], max: 5, base: 12, mods: { light: 0.05 }, name: T('Heller Docht', 'Bright Wick'), desc: T('+5% Lichtradius pro Rang', '+5% light radius per rank') },
  m_magnet: { c: 'moth', x: 620, y: 270, req: ['m_speed'], max: 5, base: 10, mods: { magnet: 0.12 }, name: T('Anziehung', 'Attraction'), desc: T('+12% Sammelradius pro Rang', '+12% pickup radius per rank') },
  m_dash:   { c: 'moth', x: 750, y: 220, req: ['m_light', 'm_magnet'], max: 5, base: 16, mods: { dashCd: 0.06 }, name: T('Flügelschlag', 'Wingbeat'), desc: T('−6% Sprint-Abklingzeit pro Rang', '−6% dash cooldown per rank') },
  m_charge: { c: 'moth', x: 830, y: 120, req: ['m_dash'], max: 1, base: 200, mods: { dashCharges: 1 }, name: T('Doppelflug', 'Double Flight'), desc: T('+1 Sprintladung', '+1 dash charge') },
  m_dur:    { c: 'moth', x: 860, y: 290, req: ['m_light'], max: 5, base: 14, mods: { duration: 0.04 }, name: T('Langes Leuchten', 'Long Glow'), desc: T('+4% Wirkungsdauer pro Rang', '+4% duration per rank') },
  // Coin – fortune (lower right)
  c_xp:     { c: 'coin', x: 610, y: 600, req: ['heart'], max: 5, base: 8, mods: { xp: 0.05 }, name: T('Wissbegier', 'Curiosity'), desc: T('+5% Erfahrung pro Rang', '+5% experience per rank') },
  c_glim:   { c: 'coin', x: 710, y: 680, req: ['c_xp'], max: 5, base: 10, mods: { glimmer: 0.1 }, name: T('Elsterauge', "Magpie's Eye"), desc: T('+10% Glimmer pro Rang', '+10% glimmer per rank') },
  c_luck:   { c: 'coin', x: 620, y: 740, req: ['c_xp'], max: 5, base: 12, mods: { luck: 0.05 }, name: T('Glücksstern', 'Lucky Star'), desc: T('+5% Glück pro Rang', '+5% luck per rank') },
  c_reroll: { c: 'coin', x: 750, y: 790, req: ['c_glim', 'c_luck'], max: 3, base: 22, mods: { rerolls: 1 }, name: T('Zweite Wahl', 'Second Choice'), desc: T('+1 Neuwurf pro Rang', '+1 reroll per rank') },
  c_banish: { c: 'coin', x: 860, y: 710, req: ['c_glim'], max: 2, base: 26, mods: { banishes: 1 }, name: T('Bannspruch', 'Banishing Word'), desc: T('+1 Verbannung pro Rang', '+1 banish per rank') },
  c_dust:   { c: 'coin', x: 830, y: 880, req: ['c_reroll'], max: 5, base: 30, mods: { stardust: 0.06 }, name: T('Sternenfänger', 'Starcatcher'), desc: T('+6% Sternstaub pro Rang', '+6% stardust per rank') },
};
export function talentCost(id, rank) {
  const t = TALENTS[id];
  return Math.round(t.base * (1 + rank * 0.75));
}
