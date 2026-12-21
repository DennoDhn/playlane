import { T } from '../core/i18n.js';
export const LANTERNS = {
  wisp: {
    name: T('Irrlicht', 'Wisp'), col: '#ffb85c', glyph: 'mote', mods: {},
    desc: T('Ausgeglichen und neugierig. Die erste Flamme, die nicht erlosch.', 'Balanced and curious. The first flame that did not go out.'),
    unlock: null,
  },
  cinder: {
    name: T('Zunder', 'Cinder'), col: '#ff6a3d', glyph: 'trail', mods: { might: 0.15, maxHp: -15, speed: 0.05 },
    desc: T('Brennt heiß und kurz. +15% Schaden, weniger Flamme.', 'Burns hot and short. +15% damage, less flame.'),
    unlock: { kind: 'stage', v: 2, text: T('Erreiche das zweite Gebiet.', 'Reach the second region.') },
  },
  rime: {
    name: T('Raureif', 'Rime'), col: '#9fe3ff', glyph: 'lance', mods: { area: 0.12, duration: 0.1, speed: -0.04 },
    desc: T('Geduldig wie Winter. +12% Fläche, +10% Dauer.', 'Patient as winter. +12% area, +10% duration.'),
    unlock: { kind: 'rescue', biome: 'archive', text: T('Befreie sie im Versunkenen Archiv.', 'Free her in the Drowned Archive.') },
  },
  tinker: {
    name: T('Funkler', 'Tinker'), col: '#b49cff', glyph: 'spark', mods: { cdr: 0.1, dashCd: 0.3 },
    desc: T('Ein Bastler aus Blitz und Messing. −10% Abklingzeit, schneller Sprint.', 'A tinkerer of lightning and brass. −10% cooldown, quicker dash.'),
    unlock: { kind: 'rescue', biome: 'clock', text: T('Befreie ihn im Uhrwerkgrund.', 'Free him in the Clockwork Hollow.') },
  },
  bramble: {
    name: T('Dornwacht', 'Bramblewatch'), col: '#8ee59a', glyph: 'thorn', mods: { maxHp: 40, regen: 0.5, speed: -0.08 },
    desc: T('Alt, langsam, unbeugsam. +40 Flamme, Regeneration.', 'Old, slow, unbending. +40 flame, regeneration.'),
    unlock: { kind: 'rescue', biome: 'grove', text: T('Befreie sie im Grünspanhain.', 'Free her in the Verdigris Grove.') },
  },
  prism: {
    name: T('Prisma', 'Prism'), col: '#fff1a8', glyph: 'prism', mods: { light: 0.3, maxHp: -10 },
    desc: T('Gebrochenes Licht, das weiter reicht. +30% Lichtradius.', 'Broken light that reaches further. +30% light radius.'),
    unlock: { kind: 'boss', v: 'stag', text: T('Besiege den Aschenhirsch.', 'Defeat the Ashen Stag.') },
  },
  moth: {
    name: T('Motte', 'Moth'), col: '#d8c9ff', glyph: 'moth', mods: { speed: 0.1, magnet: 0.4 },
    desc: T('Folgt jedem Licht. +10% Tempo, großer Sammelradius.', 'Follows every light. +10% speed, wide pickup radius.'),
    unlock: { kind: 'embers', v: 6000, text: T('Sammle insgesamt 6000 Glut.', 'Collect 6000 embers in total.') },
  },
  bell: {
    name: T('Glöckner', 'Bellringer'), col: '#9ff0ff', glyph: 'bell', mods: { area: 0.1, maxHp: 10 },
    desc: T('Läutet für die Ertrunkenen. +10% Fläche.', 'Tolls for the drowned. +10% area.'),
    unlock: { kind: 'secret', v: 'bells', text: T('Läute die drei versunkenen Glocken.', 'Ring the three sunken bells.') },
  },
  hollow: {
    name: T('Der Hohle', 'The Hollow'), col: '#b37bff', glyph: 'random2', mods: { maxHpPct: -0.4, xp: 0.5, might: 0.1 },
    desc: T('Ein Licht aus Leere. Zwei zufällige Glyphen, +50% Erfahrung, zerbrechlich.', 'A light made of void. Two random glyphs, +50% experience, fragile.'),
    unlock: { kind: 'win', text: T('Besiege die Hohle Sonne.', 'Defeat the Hollow Sun.') },
  },
};
export const LANTERN_ORDER = ['wisp', 'cinder', 'rime', 'tinker', 'bramble', 'prism', 'moth', 'bell', 'hollow'];
