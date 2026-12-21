import { T } from '../core/i18n.js';

export const BIOMES = {
  moor: {
    name: T('Aschenmoor', 'Ashen Moor'),
    sub: T('Wo die erste Laterne fiel', 'Where the first lantern fell'),
    ground: ['#2a2420', '#352b25', '#1f1a18'], accent: '#ff7a3a', ambient: '#3b3352', fog: '#120f1c',
    decorLight: '#ff7a3a', decor: ['grass', 'stone', 'ember', 'bone'],
    obstacles: ['menhir', 'deadtree'], obstacleCount: 70,
    enemies: { shade: 10, skitter: 6, lurker: 2, dasher: 3, bomber: 2 },
    boss: 'stag', music: { root: 50, scale: [0, 3, 5, 7, 10], tempo: 84 },
  },
  archive: {
    name: T('Versunkenes Archiv', 'Drowned Archive'),
    sub: T('Hier ertranken die Namen der Sterne', 'Where the names of stars drowned'),
    ground: ['#1b2830', '#223440', '#141e25'], accent: '#5fe0ff', ambient: '#283a52', fog: '#0b121c',
    decorLight: '#4fd8ff', decor: ['tile', 'puddle', 'page', 'stone'],
    obstacles: ['pillar', 'shelf'], obstacleCount: 80,
    enemies: { shade: 8, spitter: 5, circler: 4, splitter: 3, snuffer: 2 },
    boss: 'bell', music: { root: 47, scale: [0, 2, 3, 7, 8], tempo: 76 },
  },
  grove: {
    name: T('Grünspanhain', 'Verdigris Grove'),
    sub: T('Ein Wald, der im Schlaf atmet', 'A forest that breathes in its sleep'),
    ground: ['#1d2a1f', '#253627', '#152018'], accent: '#8ee59a', ambient: '#283d36', fog: '#0c1610',
    decorLight: '#7dffb0', decor: ['moss', 'shroom', 'fern', 'root'],
    obstacles: ['tree', 'stump'], obstacleCount: 95,
    enemies: { skitter: 8, lurker: 3, splitter: 4, bomber: 3, spitter: 3 },
    boss: 'thornmother', music: { root: 52, scale: [0, 2, 4, 7, 9], tempo: 80 },
  },
  clock: {
    name: T('Uhrwerkgrund', 'Clockwork Hollow'),
    sub: T('Die Zeit läuft hier rückwärts – und ungern', 'Time runs backwards here – reluctantly'),
    ground: ['#2b241c', '#3a3024', '#1e1914'], accent: '#ffb347', ambient: '#3d3344', fog: '#14100c',
    decorLight: '#ffb347', decor: ['plate', 'rivet', 'cog', 'lamp'],
    obstacles: ['gear', 'pipe'], obstacleCount: 75,
    enemies: { dasher: 5, circler: 5, snuffer: 3, lurker: 3, spitter: 4, shade: 4 },
    boss: 'orrery', music: { root: 45, scale: [0, 2, 3, 5, 7, 10], tempo: 92 },
  },
  eclipse: {
    name: T('Herz der Finsternis', 'Eclipse Heart'),
    sub: T('Wo die Sonne hohl wurde', 'Where the sun grew hollow'),
    ground: ['#1c1626', '#261d33', '#120e1a'], accent: '#b37bff', ambient: '#30224a', fog: '#0c0814',
    decorLight: '#b37bff', decor: ['crystal', 'crack', 'stone', 'ember'],
    obstacles: ['crystal', 'monolith'], obstacleCount: 70,
    enemies: { shade: 6, skitter: 5, lurker: 3, spitter: 3, dasher: 3, splitter: 3, snuffer: 3, circler: 3, bomber: 3 },
    boss: 'hollowsun', music: { root: 43, scale: [0, 1, 5, 7, 8], tempo: 96 },
  },
};
export const MIDDLE_BIOMES = ['archive', 'grove', 'clock'];

// Path modifiers offered when choosing the next biome.
export const PATH_MODS = {
  calm:     { name: T('Stille Nacht', 'Quiet Night'), desc: T('Weniger Schatten, normaler Lohn.', 'Fewer shades, normal rewards.'), spawn: 0.8 },
  bloodmoon:{ name: T('Blutmond', 'Blood Moon'), desc: T('Doppelt so viele Eliten, +1 Relikt am Ende.', 'Twice the elites, +1 relic at the end.'), elite: 2, bonusRelic: 1 },
  starlit:  { name: T('Sternennacht', 'Starlit Night'), desc: T('+30% Erfahrung, Schatten sind schneller.', '+30% experience, shades are faster.'), xp: 0.3, enemySpd: 0.12 },
  gilded:   { name: T('Vergoldete Nacht', 'Gilded Night'), desc: T('+100% Glimmer, mehr Goldschatten.', '+100% glimmer, more golden shades.'), glimmer: 1, golden: 2 },
  deepdark: { name: T('Tiefe Dunkelheit', 'Deep Dark'), desc: T('−20% Licht, +40% Sternstaub.', '−20% light, +40% stardust.'), light: -0.2, stardust: 0.4 },
  swarm:    { name: T('Schwarmnacht', 'Swarm Night'), desc: T('+40% Schatten, +25% Erfahrung.', '+40% shades, +25% experience.'), spawn: 1.4, xp: 0.25 },
};
