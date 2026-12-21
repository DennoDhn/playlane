# Entwicklung

## Voraussetzungen
Node 20+ (nur für Tests/Werkzeuge), Python 3 oder ein anderer statischer Server. Für E2E und Icons: Playwright mit Chromium.

## Ablauf
```bash
npm run serve        # http://localhost:8080
npm test             # ~30 s: Daten-, Speicher- und Simulationstests
npm run e2e          # Browser-Smoke inkl. Offline-Neustart (Server muss laufen)
npm run e2e:dev      # Developer Control Center im Browser (--mobile für iPhone-Ansicht)
```
Vor dem Veröffentlichen aktualisiert der Deploy-Workflow automatisch die Precache-Liste in `sw.js`. Lokal: `npm run precache`.

## Entwicklermodus
- Aktivieren: `?dev=1` oder 7× auf die Versionsnummer (Einstellungen → Spiel). Verlassen über das Panel oder die Einstellungen.
- **Developer Control Center** (`F2`, `` ` `` oder Knopf „DEV“). Es bietet Zustandseditor, Inhalte, Simulationssteuerung, Inspektor, Leistungsmonitor, Spielstand-Labor und die vollständige Systemprüfung. Beschreibung und Funktionsmatrix stehen in [DEVCENTER.md](DEVCENTER.md).
- Konsole: `__dev.exec('aktion', { … })`, `__dev.catalogue()`, `__dev.log`.
- Test-Spielstände liegen getrennt unter `emberwake.dev.*` und sind als Testspielstand markiert. Reguläre Stände sind nur lesbar.
- `tools/preview.html?seed=1&biome=grove&t=30&boss=1` rendert einen Bot-Lauf ohne UI (Grafik-Debugging).

## Balancing
`npm run simulate -- <läufe> <laterne> <düsternis> <bot-können> <talentstufe>` spielt komplette Reisen mit dem Autopiloten (`src/sim/bot.js`) und gibt Gebietsdauern, Stufen und Builds aus. Die Zielkorridore stehen in [DESIGN.md](DESIGN.md#6-schwierigkeit-und-balance).

## Inhalte hinzufügen
- **Glyphe:** Eintrag in `src/data/glyphs.js` (Tag, Icon, Partnersiegel, Stufenwerte), Verhalten in `src/sim/weapons.js` (`updateWeapons`), Darstellung in `src/render/renderer.js` (`drawWeapons`) und ggf. Sound in `src/audio/audio.js`.
- **Relikt:** Eintrag in `src/data/relics.js`; reine Werte über `mods`, Regeländerungen über die Relikt-ID (`has(s, 'id')`) in der Simulation.
- **Gegner:** `src/data/enemies.js` + KI-Typ in `src/sim/enemyai.js`; Augen/Farbe in `src/render/sprites.js`.
- **Gebiet:** `src/data/biomes.js` (Farben, Musik, Hindernisse, Gegnergewichte, Wächter) + Geländemerkmale in `src/render/terrain.js`.
- **Texte** immer zweisprachig mit `T('deutsch', 'english')`. `tests/data.test.js` prüft Vollständigkeit und Verweise.

## Versionierung
- `GAME_VERSION` (SemVer) in `src/save/profile.js` und `package.json`, Einträge im `CHANGELOG.md`.
- Ändert sich das Profilformat: `PROFILE_VERSION` erhöhen und eine Migration in `MIGRATIONS` ergänzen (+ Test in `tests/save.test.js`).
- Ändert sich der Reisezustand inkompatibel: `SIM_VERSION` erhöhen.

## Qualitätssicherung (Checkliste vor einem Release)
- `npm test` grün, `npm run e2e` grün, `npm run e2e:dev` und `npm run e2e:dev -- --mobile` grün.
- Systemprüfung im Control Center: keine Fehlschläge.
- Screenshots Desktop (1280×720) und Telefon hochkant (390×844) für Titel, Laternen, Lauf, Stufenaufstieg, Pfad, Händler, Ergebnis.
- Simulation: Zielkorridore eingehalten.
- Offline: Seite neu laden ohne Netz, Reise fortsetzen.
