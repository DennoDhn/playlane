# Changelog

Das Projekt folgt [Semantic Versioning](https://semver.org/lang/de/). Die Spielversion steht in `src/save/profile.js` (`GAME_VERSION`), die Spielstand-Formatversion in `PROFILE_VERSION`, die Format-Version laufender Reisen in `src/sim/state.js` (`SIM_VERSION`).

## [1.0.0] – 2026-12-21
Erste veröffentlichte Version.

### Spiel
- Kernschleife: Licht als Waffe und Lebensader, Feuerschalen, Mitternacht, Wächter, Morgendämmerung, Riss & Pfadwahl.
- 5 Gebiete (Aschenmoor, Versunkenes Archiv, Grünspanhain, Uhrwerkgrund, Herz der Finsternis) mit 5 Wächtern.
- 10 Glyphen mit Evolutionen, 12 Siegel, 32 Relikte, 5 Resonanzen, 11 Gegnertypen, 4 Elite-Affixe.
- Ereignisse: Mottenhändler, Blutschrein, gefangene Laternen, versunkene Glocken (Geheimnis), Mondbrunnen, Goldschatten, Schattenflut, Sternenfall.
- 9 Laternen, Konstellation mit 25 Sternen, Düsternis 0–10, Endlosmodus, Tägliches Omen.
- Kodex mit Bestiarium, Glyphen, Relikten, Erinnerungen, 30 Erfolgen, Statistik und Verlauf.

### Technik
- Installierbare PWA mit Offline-Cache, eigene Icons, Vollbild auf Mobilgeräten.
- 3 Speicherplätze, Autosave inkl. laufender Reise, Export/Import mit Prüfsumme, Migration v0→v1→v2.
- Grafikqualität (Auto/Niedrig/Mittel/Hoch) mit automatischer Anpassung, Auflösungsskalierung.
- Getrennte Lautstärken (Gesamt, Musik, Effekte, Umgebung), iOS-Audio-Freischaltung.
- Entwicklermodus mit getrennten Test-Spielständen.
- Unit-, Simulations- und E2E-Tests; GitHub-Pages-Deployment per Actions.
