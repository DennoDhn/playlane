# EMBERWAKE – Die letzte Laterne

> *Es gab einmal tausend Laternen über dem Moor. Jetzt gibt es nur noch eine.*

**Emberwake** ist ein atmosphärisches Action-Roguelite, in dem **Licht die zentrale Ressource** ist. Du trägst die letzte Laterne durch eine Welt aus Schatten. Deine Glyphen treffen nur, was dein Licht berührt – Schatten, die dein Licht ersticken, sind gefährlicher als jene, die dich beißen.

▶ **Spielen:** https://dennodhn.github.io/playlane/
(Als App installieren: iPhone/iPad → Safari → *Teilen* → *Zum Home-Bildschirm*; Android/Chrome/Edge → *App installieren*.)

## In 10 Sekunden verstanden
- **Bewegen** – WASD/Pfeiltasten, irgendwo auf den Bildschirm ziehen, oder Gamepad-Stick.
- **Sprint** – Leertaste/Shift, Knopf rechts unten, A/RB. Kurz unverwundbar.
- **Angreifen** – automatisch. Aber nur Schatten **in deinem Licht**.
- **Ziel** – Entzünde die drei Feuerschalen, überlebe bis Mitternacht, besiege den Wächter, schreite durch den Riss.

## Was dich erwartet
- **10 Glyphen** (Waffen) mit je 6 Stufen und einer **Evolution** zusammen mit dem passenden Siegel.
- **12 Siegel**, **32 Relikte** (inkl. verfluchter und geheimer), **Element-Resonanzen** (Flamme, Frost, Sturm, Strahlen, Grün).
- **5 Gebiete** mit eigener Musik, Atmosphäre und Gegnern, **5 Wächter** mit mehrphasigen Mustern, **Pfadwahl** mit Nacht-Modifikatoren.
- **Ereignisse**: der Mottenhändler, Blutschreine, gefangene Laternen, versunkene Glocken, der Mondbrunnen, Goldschatten, Sternenfall, Schattenflut.
- **9 Laternen** (Charaktere) mit eigenen Stärken – manche muss man erst finden.
- **Die Konstellation**: ein Sternbild-Talentbaum für dauerhaften Fortschritt mit Sternstaub.
- **Düsternis 0–10** als Endgame, **Endlosmodus**, **Tägliches Omen** (für alle gleich, Seed nach Datum).
- **Kodex**: Bestiarium, Glyphen, Relikte, 12 Erinnerungen, 30 Erfolge, Statistik & Reiseverlauf.

## Technik in Kürze
- Reines HTML/CSS/JavaScript (ES-Module), **kein Build-Schritt**, keine externen Dienste, keine Abhängigkeiten zur Laufzeit.
- Canvas-2D-Renderer mit **Lightmap, dynamischen Schatten**, Partikeln, prozeduralem Gelände und prozeduralen Sprites.
- **Alle Klänge und die Musik werden live per WebAudio synthetisiert** – generative Musik je Gebiet und Stimmung.
- **Installierbare PWA**, vollständig **offline** spielbar, 3 Speicherplätze, Autosave (auch mitten in einer Reise), Export/Import, versionierte Spielstand-Migration.
- Deterministische Simulation → Tägliches Omen, Headless-Balancing per Bot, bit-genaue Fortsetzung.
- Zweisprachig: **Deutsch / Englisch**.

## Entwickeln
```bash
npm run serve          # lokaler Server auf http://localhost:8080
npm test               # Unit- und Simulationstests (Node 20+)
npm run e2e            # Browser-Smoke-Test inkl. Offline (Playwright, Server muss laufen)
npm run simulate -- 8 wisp 0 1 0   # Balancing: Läufe Laterne Düsternis Bot-Können Talentstufe
npm run precache       # Offline-Dateiliste in sw.js aktualisieren
```
**Entwicklermodus:** `?dev=1` an die URL hängen oder in *Einstellungen → Spiel* 7× auf die Versionsnummer tippen. Der Modus nutzt **eigene Test-Spielstände** und öffnet mit `F2` oder dem Knopf „DEV“ das **Developer Control Center** mit Zustandseditor, Simulationssteuerung, Inspektor, Leistungsmonitor, Spielstand-Labor und vollständiger Systemprüfung. Details stehen in [docs/DEVCENTER.md](docs/DEVCENTER.md).

Weitere Dokumentation:
- [docs/DESIGN.md](docs/DESIGN.md) – Konzeptphase (10 Konzepte, Bewertung, Entscheidung) und Spieldesign
- [docs/TECHNICAL.md](docs/TECHNICAL.md) – Architektur, Rendering, Audio, Speichern, PWA
- [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) – Arbeitsweise, Tests, Debugging, Inhalte hinzufügen
- [docs/ROADMAP.md](docs/ROADMAP.md) – Erweiterungsplan
- [CHANGELOG.md](CHANGELOG.md)

## Lizenz
Code: MIT. Schriften (Cinzel, Jost): SIL Open Font License 1.1. Alle Grafiken, Klänge und Musik werden prozedural erzeugt.
