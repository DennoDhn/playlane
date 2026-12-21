# Changelog

Das Projekt folgt [Semantic Versioning](https://semver.org/lang/de/). Die Spielversion steht in `src/save/profile.js` (`GAME_VERSION`), die Spielstand-Formatversion in `PROFILE_VERSION`, die Format-Version laufender Reisen in `src/sim/state.js` (`SIM_VERSION`).

## [1.1.0] – 2026-12-21
Developer Control Center 2.0. Der Entwicklerbereich wurde vollständig analysiert, repariert und neu aufgebaut. Die Funktionsmatrix steht in [docs/DEVCENTER.md](docs/DEVCENTER.md).

### Neu
- **Zentrale Entwickler-Schnittstelle** (`src/dev/api.js`) mit 64 registrierten Aktionen. Sie bietet Eingabevalidierung, Bestätigung destruktiver Aktionen, Rückgängig (40 Stufen), automatisches Zurückrollen bei Fehlern, Konsistenzprüfung, Ereignisprotokoll und automatische UI-Synchronisation.
- **Dashboard** mit den Tabs Schnell, Zustand, Inhalte, Simulation, Inspektor, Leistung, Spielstände und Prüfung. Dazu kommen Suche über alle Aktionen, Favoriten, Toasts, Wert-Animationen sowie Vollbild auf iPhone mit 16-px-Eingaben und großen Touch-Zielen.
- **Simulationssteuerung:** Pause, Einzelschritte, Zeitfaktor ×0,1–×8 bei festem Zeitschritt, Vorspulen mit Autopilot und Konsistenzprüfung, Ereignisse direkt auslösen, Seed setzen, Live-Parameter (Spawnrate, Gegnerleben, Schaden, Erfahrung).
- **Inspektor** mit strukturierten Abschnitten, Rohzustand-Suche und gefiltertem Protokoll (Aktionen, Fehler, Warnungen, Spielereignisse, Zustandsänderungen, JS-Fehler).
- **Leistungsmonitor** mit Simulation/Rendering/UI getrennt, FPS, p95, Objekten, Ladezeiten, Speicher, Service Worker, Caches und Audio. Nicht messbare Werte stehen ausdrücklich als „nicht verfügbar“ da.
- **Spielstand-Labor:** Test-Slots, Snapshots, Fortschrittsstufen, Duplizieren, reguläre Stände nur lesend bzw. als Test-Kopie, Validierung, Migrationstest, Suche nach beschädigten Ständen, Werkseinstellungen nur für den Entwickler-Namensraum.
- **Vollständige Systemprüfung** (33 Prüfungen in 10 Bereichen, isoliert im Namensraum `emberwake.diag`) mit Bericht als JSON oder Markdown.
- Testspielstände werden markiert und auf Titel- und Ergebnisbildschirm angezeigt.

### Behoben
- Nach einem Start per Klick/Tippen warfen Enter und die **Leertaste (Sprint)** das Spiel mitten in einer Reise zurück auf den Titelbildschirm.
- Fortgesetzte Reisen verliefen minimal anders als ununterbrochene (Takt der Feuerschalen ging beim Speichern verloren).
- Entwicklermodus: „Feuerschalen entzünden“ war wirkungslos, Ereignisse wurden unzuverlässig ausgelöst und der Zeitraffer war gedeckelt. Eingaben in Formularfelder bewegten die Figur, Menüs zeigten Profiländerungen erst nach einem Bildschirmwechsel, und das Zurücksetzen lief ohne Bestätigung.

### Tests
- `tests/dev.test.js` (16 Tests, deckt jede Aktion ab), `tests/e2e/devcenter.mjs` (Desktop und iPhone) und ein Regressionstest für den Leertasten-Fehler in `tests/e2e/smoke.mjs`.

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
