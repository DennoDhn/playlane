import { T } from '../core/i18n.js';
// Pattern parameters are interpreted by sim/bosses.js
export const BOSSES = {
  stag: {
    name: T('Der Aschenhirsch', 'The Ashen Stag'), title: T('Wächter des Moores', 'Warden of the Moor'),
    hp: 1500, r: 36, spd: 78, dmg: 18, col: '#ff7a3a',
    phases: [
      { at: 1.0, rest: 1.25, patterns: [['charge', { n: 1 }], ['ring', { n: 14, spd: 170 }], ['summon', { type: 'skitter', n: 8 }], ['charge', { n: 2 }]] },
      { at: 0.5, rest: 0.95, patterns: [['charge', { n: 3 }], ['ring', { n: 22, spd: 190, waves: 2 }], ['zones', { n: 6, r: 62 }], ['summon', { type: 'bomber', n: 4 }]] },
    ],
  },
  bell: {
    name: T('Die Ertrunkene Glocke', 'The Drowned Bell'), title: T('Wächterin des Archivs', 'Warden of the Archive'),
    hp: 2100, r: 40, spd: 46, dmg: 16, col: '#5fe0ff',
    phases: [
      { at: 1.0, rest: 1.3, patterns: [['spiral', { arms: 3, dur: 2.6, spd: 160 }], ['wave', { n: 2 }], ['summon', { type: 'spitter', n: 3 }]] },
      { at: 0.5, rest: 1.0, patterns: [['spiral', { arms: 5, dur: 3.2, spd: 170 }], ['wave', { n: 3 }], ['aimed', { n: 5, volleys: 3 }], ['summon', { type: 'circler', n: 4 }]] },
    ],
  },
  thornmother: {
    name: T('Die Dornenmutter', 'The Thornmother'), title: T('Wächterin des Hains', 'Warden of the Grove'),
    hp: 2600, r: 44, spd: 40, dmg: 18, col: '#8ee59a',
    phases: [
      { at: 1.0, rest: 1.3, patterns: [['zones', { n: 7, r: 58 }], ['aimed', { n: 7, volleys: 2, spread: 0.9 }], ['summon', { type: 'splitter', n: 3 }]] },
      { at: 0.45, rest: 1.0, patterns: [['zones', { n: 12, r: 66 }], ['ring', { n: 28, spd: 150, waves: 2 }], ['aimed', { n: 9, volleys: 3, spread: 1.1 }], ['summon', { type: 'bomber', n: 4 }]] },
    ],
  },
  orrery: {
    name: T('Das Orrery', 'The Orrery'), title: T('Wächter des Uhrwerks', 'Warden of the Clockwork'),
    hp: 3000, r: 42, spd: 52, dmg: 18, col: '#ffb347',
    phases: [
      { at: 1.0, rest: 1.2, patterns: [['laser', { arms: 2, spin: 0.75, dur: 4 }], ['aimed', { n: 4, volleys: 3 }], ['ring', { n: 18, spd: 180 }]] },
      { at: 0.5, rest: 0.9, patterns: [['laser', { arms: 3, spin: 0.9, dur: 4.5 }], ['spiral', { arms: 4, dur: 2.5, spd: 180 }], ['charge', { n: 2 }], ['summon', { type: 'dasher', n: 4 }]] },
    ],
  },
  hollowsun: {
    name: T('Die Hohle Sonne', 'The Hollow Sun'), title: T('Das Ende aller Lichter', 'The end of all lights'),
    hp: 4400, r: 52, spd: 50, dmg: 22, col: '#b37bff', final: true,
    phases: [
      { at: 1.0, rest: 1.15, patterns: [['ring', { n: 24, spd: 170, waves: 2 }], ['spiral', { arms: 4, dur: 2.6, spd: 170 }], ['summon', { type: 'snuffer', n: 3 }]] },
      { at: 0.6, rest: 1.0, patterns: [['laser', { arms: 3, spin: 0.8, dur: 4 }], ['zones', { n: 9, r: 64 }], ['charge', { n: 2 }], ['aimed', { n: 7, volleys: 3 }]] },
      { at: 0.25, rest: 0.8, eclipse: true, patterns: [['laser', { arms: 4, spin: 1.0, dur: 4 }], ['wave', { n: 3 }], ['spiral', { arms: 6, dur: 3, spd: 180 }], ['zones', { n: 12, r: 64 }], ['summon', { type: 'bomber', n: 5 }]] },
    ],
  },
};
