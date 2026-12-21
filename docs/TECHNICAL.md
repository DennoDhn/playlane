# Technische Dokumentation

## Überblick
```
index.html, styles.css, manifest.webmanifest, sw.js
src/
  main.js            Einstieg, Service-Worker-Registrierung
  game.js            Controller: Loop, Bildschirmfluss, Speichern, Demo im Titel
  input.js           Tastatur, Touch-Joystick (schwebend/fest), Maus, Gamepad
  core/              rng (mulberry32, Rauschen), math, i18n (DE/EN)
  data/              Glyphen, Siegel, Relikte, Gegner, Gebiete, Wächter, Laternen, Talente, Erfolge, Lore
  sim/               deterministische Simulation (kein DOM)
  render/            Canvas-Renderer, Gelände, Sprites, Partikel, Akteure, Icons
  audio/             WebAudio-Synthese: Musik, Ambience, Effekte
  save/              Profil-Modell & Migration, localStorage-Slots, Meta-Fortschritt
  ui/                DOM-UI: HUD + Auswahlfenster, Menüs, Developer Control Center
  dev/               Entwickler-Schnittstelle (Aktionen, Undo, Protokoll), Invarianten, Monitor, Systemprüfung
tools/               simulate.mjs, gen-precache.mjs, gen-icons.mjs, preview.html
tests/               node:test Unit-/Simulations-/Dev-Tests, e2e/smoke.mjs + e2e/devcenter.mjs (Playwright)
```
Kein Build-Schritt: Die Dateien werden genau so ausgeliefert, wie sie im Repository liegen.

## Simulation (`src/sim`)
- Der gesamte Spielzustand einer Reise ist ein **einfaches JSON-Objekt**. Laufzeit-Caches beginnen mit `_` (z. B. `_fx`, `_obGrid`) und werden beim Serialisieren weggelassen.
- Zufall ausschließlich über `s.rng` (Mulberry32-Zustand im Objekt) → **deterministisch** bei gleichem Seed und gleichen Eingaben. Darauf beruhen das Tägliche Omen, die Tests und die bit-genaue Fortsetzung gespeicherter Reisen.
- Fester Zeitschritt `DT = 1/60`, Akkumulator im Controller, maximal 6 Schritte pro Frame.
- Die Simulation erzeugt **Effekt-Ereignisse** in `s._fx` (`{k:'kill', x, y, …}`), die Renderer, Audio und HUD konsumieren. So bleibt die Simulation frei von DOM/Audio und läuft headless in Node.
- Gegner-Abfragen über ein räumliches Raster (72 Einheiten), Hindernisse über ein zweites Raster.
- Modals (Stufenaufstieg, Relikt, Truhe, Händler, Schrein, Pfad) sind Zustand `s.pause = { kind, … }` und werden über `resolve(s, action, arg)` aufgelöst – identisch für UI und Bot.

## Rendering (`src/render`)
Pipeline pro Frame:
1. **Gelände** in 256er-Chunks, prozedural (Rauschen + Biom-Features), gecacht (LRU 90), max. 4 neue Chunks pro Frame.
2. **Akteure** y-sortiert: prozedurale Gegner-Sprites (8 Animationsframes, 2× aufgelöst, gecacht), handgezeichnete Wächter/Spieler/Objekte als Canvas-Pfade.
3. **Lightmap** in reduzierter Auflösung: Umgebungsfarbe + additive Lichter; das Spielerlicht wirft **dynamische Schatten** an Hindernissen (Schattenpolygone per `destination-out`). Komposition per `multiply`.
4. **Emissiver Pass** (additiv): Augen, Geschosse, Glut, Glühen – leuchtet auch im Dunkeln.
5. **Overlays**: Indikatoren außerhalb des Bildes, Vignette, Treffer-Flash, Filmkorn.
Kamera mit Vorlauf, Shake, Kick und Hitstop. Qualitätsstufen ändern Lightmap-Auflösung, Schatten, Partikelbudget, Geländedetail. „Auto“ passt die Stufe anhand der Framezeit an.

## Audio (`src/audio`)
- Busse: Master → Musik / Effekte / Umgebung (je eigene Lautstärke), Faltungshall aus generierter Impulsantwort.
- Generative Musik: Sequencer mit Lookahead-Scheduling; Pads, Bass, Arpeggios mit Delay, FM-Glocken, Drums nach Intensität.
- iOS/Safari: AudioContext wird bei der ersten Berührung entsperrt (stiller Puffer); bei `visibilitychange` wird suspendiert/fortgesetzt.

## Speichern (`src/save`)
- **3 Slots** in `localStorage` unter `emberwake.slot.N`, Einstellungen unter `emberwake.settings`.
- **Entwicklermodus** verwendet den Namensraum `emberwake.dev.*`, die Systemprüfung `emberwake.diag.*`. Echte Spielstände bleiben unberührt; `devWrite()` verweigert Schreibzugriffe im regulären Namensraum. Architektur der Entwickler-Schnittstelle: [DEVCENTER.md](DEVCENTER.md#2-architektur).
- **Live-Parameter:** `s.tune` (`spawn`, `enemyHp`, `dmgTaken`, `playerDmg`, `xp`) wird an genau je einer Stelle der Simulation multipliziert und mit dem Lauf gespeichert. Fehlt das Feld, wirkt ×1.
- **Laufende Reisen** werden alle 10 s, beim Pausieren, bei `visibilitychange` und `pagehide` als serialisierter Zustand im Profil gespeichert (`profile.suspended`).
- **Migration:** `PROFILE_VERSION` + `MIGRATIONS[v]` (v0→v1→v2); danach füllt `fill()` fehlende Felder aus dem Standardprofil auf und repariert falsche Typen. Neuere Formate werden abgelehnt statt zerstört. Unlesbare Slots werden als `*.corrupt` gesichert.
- **Export/Import:** JSON-Hülle `{format:'emberwake-save', game, v, checksum, data}` mit Prüfsumme gegen Beschädigung.
- Reisen haben eine eigene `SIM_VERSION`; inkompatible Reisen werden verworfen, das Profil bleibt erhalten.

## PWA
- `manifest.webmanifest` (Vollbild, Icons inkl. maskable), Apple-Meta-Tags und Touch-Icon.
- `sw.js`: Precache aller Dateien (Liste + Cache-Name per Inhalts-Hash, erzeugt von `tools/gen-precache.mjs`, automatisch im Deploy), Cache-first für Assets, App-Shell für Navigationen, alte Caches werden beim Aktivieren gelöscht. Ein Update wird per Toast angekündigt.
- `?nosw` in der URL deaktiviert den Service Worker (Debugging).

## Leistung
- Objekt-Pools und In-Place-Kompaktierung, Sprite-Caches, Lightmap mit 22–50 % Auflösung, Partikelbudget je Qualitätsstufe.
- Gemessen (Desktop, Software-Rendering in CI): ≈ 3–4 ms Renderzeit pro Frame bei voller Qualität.
