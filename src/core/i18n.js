// Tiny bilingual (DE/EN) localisation layer.
let lang = 'de';
export const T = (de, en) => ({ de, en });
export function setLang(l) { lang = l === 'en' ? 'en' : 'de'; document?.documentElement?.setAttribute?.('lang', lang); }
export function getLang() { return lang; }
export function detectLang() {
  try { return (navigator.language || 'de').toLowerCase().startsWith('de') ? 'de' : 'en'; } catch { return 'de'; }
}
export function tr(x) {
  if (x == null) return '';
  if (typeof x === 'string') return x;
  return x[lang] ?? x.en ?? x.de ?? '';
}
// UI string table
const S = {
  tapToBegin: T('Tippen, um zu beginnen', 'Tap to begin'),
  continueRun: T('Reise fortsetzen', 'Continue journey'),
  newRun: T('Neue Reise', 'New journey'),
  daily: T('Omen des Tages', 'Daily Omen'),
  constellation: T('Sternbild', 'Constellation'),
  lanterns: T('Laternen', 'Lanterns'),
  codex: T('Kodex', 'Codex'),
  settings: T('Einstellungen', 'Settings'),
  saves: T('Spielstände', 'Save slots'),
  back: T('Zurück', 'Back'),
  start: T('Aufbrechen', 'Set out'),
  resume: T('Weiter', 'Resume'),
  abandon: T('Reise aufgeben', 'Abandon journey'),
  pause: T('Pause', 'Paused'),
  levelUp: T('Die Flamme wächst', 'The flame grows'),
  chooseOne: T('Wähle eine Gabe', 'Choose a gift'),
  reroll: T('Neu würfeln', 'Reroll'),
  banish: T('Verbannen', 'Banish'),
  skip: T('Überspringen', 'Skip'),
  newGlyph: T('Neue Glyphe', 'New glyph'),
  newSigil: T('Neues Siegel', 'New sigil'),
  evolution: T('Evolution', 'Evolution'),
  level: T('Stufe', 'Level'),
  victory: T('Die Dämmerung bricht an', 'Dawn breaks'),
  defeat: T('Die Flamme erlischt', 'The flame goes out'),
  starmotes: T('Sternstaub', 'Stardust'),
  glimmer: T('Glimmer', 'Glimmer'),
  braziers: T('Feuerschalen', 'Braziers'),
  wardenAwakens: T('Der Wächter erwacht', 'The Warden awakens'),
  lightBraziers: T('Entzünde die Feuerschalen', 'Light the braziers'),
  enterRift: T('Betritt den Riss', 'Enter the rift'),
  choosePath: T('Wähle deinen Pfad', 'Choose your path'),
  relicChoice: T('Ein Relikt erwacht', 'A relic awakens'),
  gloom: T('Düsternis', 'Gloom'),
  locked: T('Verschlossen', 'Locked'),
  unlocked: T('Freigeschaltet', 'Unlocked'),
  close: T('Schließen', 'Close'),
  buy: T('Kaufen', 'Buy'),
  leave: T('Gehen', 'Leave'),
  accept: T('Annehmen', 'Accept'),
  decline: T('Ablehnen', 'Decline'),
  endless: T('Endlose Nacht', 'Endless Night'),
  returnToTitle: T('Zum Titel', 'To title'),
  tryAgain: T('Erneut aufbrechen', 'Set out again'),
  continueEndless: T('In die endlose Nacht', 'Into the endless night'),
};
export function t(key) { return tr(S[key]) || key; }
