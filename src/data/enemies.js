import { T } from '../core/i18n.js';
// ai: chase | swarm | ranged | dash | orbit | bomber | flee | snuff
export const ENEMIES = {
  shade:   { ai: 'chase',  hp: 10, spd: 62,  dmg: 8,  r: 13, xp: 1, mass: 1,   name: T('Schatten', 'Shade'), lore: T('Was übrig bleibt, wenn ein Licht vergessen wird.', 'What remains when a light is forgotten.') },
  skitter: { ai: 'swarm',  hp: 5,  spd: 118, dmg: 5,  r: 9,  xp: 1, mass: 0.6, name: T('Huscher', 'Skitter'), lore: T('Sie kommen nie allein und nie leise genug.', 'They never come alone, and never quietly enough.') },
  lurker:  { ai: 'chase',  hp: 70, spd: 40,  dmg: 16, r: 23, xp: 5, mass: 4,   name: T('Lauerer', 'Lurker'), lore: T('Ein Berg aus geronnener Nacht.', 'A mountain of curdled night.') },
  spitter: { ai: 'ranged', hp: 20, spd: 56,  dmg: 10, r: 14, xp: 3, mass: 1.2, name: T('Speier', 'Spitter'), lore: T('Spuckt Tinte, die Licht frisst.', 'Spits ink that devours light.') },
  dasher:  { ai: 'dash',   hp: 26, spd: 70,  dmg: 13, r: 14, xp: 3, mass: 1.4, name: T('Stürmer', 'Dasher'), lore: T('Er zögert. Dann nicht mehr.', 'It hesitates. Then it does not.') },
  splitter:{ ai: 'chase',  hp: 32, spd: 52,  dmg: 10, r: 17, xp: 3, mass: 2,   split: 'skitter', name: T('Spalter', 'Splitter'), lore: T('Zwei Hälften, die sich nie einig waren.', 'Two halves that never agreed.') },
  snuffer: { ai: 'snuff',  hp: 40, spd: 50,  dmg: 9,  r: 16, xp: 4, mass: 2,   name: T('Löscher', 'Snuffer'), lore: T('Trägt den Kerzenhut aller erloschenen Laternen.', 'Wears the candle-hat of every lantern gone dark.') },
  circler: { ai: 'orbit',  hp: 22, spd: 95,  dmg: 11, r: 13, xp: 3, mass: 1,   name: T('Kreiser', 'Circler'), lore: T('Kreist, bis du müde wirst.', 'Circles until you grow tired.') },
  bomber:  { ai: 'bomber', hp: 16, spd: 88,  dmg: 26, r: 14, xp: 2, mass: 1,   name: T('Glutbläher', 'Bloater'), lore: T('Ein Bauch voller gestohlener Glut.', 'A belly full of stolen embers.') },
  golden:  { ai: 'flee',   hp: 160, spd: 150, dmg: 0, r: 14, xp: 10, mass: 1,  name: T('Goldschatten', 'Golden Shade'), lore: T('Er hortet, was andere verloren haben.', 'It hoards what others have lost.') },
  bellguard:{ ai: 'chase', hp: 120, spd: 58, dmg: 14, r: 18, xp: 8, mass: 3,   name: T('Käfigwächter', 'Cage Warden'), lore: T('Bewacht, was es nicht versteht.', 'Guards what it does not understand.') },
};

export const ELITE_AFFIXES = {
  hasted:   { name: T('Gehetzt', 'Hasted'), col: '#ffcf4d' },
  vampiric: { name: T('Vampirisch', 'Vampiric'), col: '#ff4a6b' },
  shielded: { name: T('Geschirmt', 'Shielded'), col: '#8fd8ff' },
  brood:    { name: T('Brütend', 'Brooding'), col: '#8ee59a' },
};
