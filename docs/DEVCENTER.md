# Developer Control Center 2.0

Die Kontrollzentrale für Entwickler und Tester. Sie ist nur im Entwicklermodus verfügbar: `?dev=1` an die URL hängen oder in *Einstellungen → Spiel* 7× auf die Versionsnummer tippen. Öffnen mit dem Knopf **DEV**, `F2` oder `` ` ``.

Jedes Bedienelement führt eine registrierte Aktion der zentralen Entwickler-Schnittstelle aus. Es gibt keine Attrappen. Alle Messwerte stammen aus echten Messungen oder dem echten Spielzustand. Was nicht messbar ist, steht als **„nicht verfügbar“** da.

## 1. Analyse des bisherigen Entwicklerbereichs (v1.0) – Funktionsmatrix

Jede Funktion des alten Panels wurde im laufenden Spiel ausgeführt und auf ihre tatsächliche Wirkung geprüft.

| Funktion (v1.0) | Wirkung im Spiel | Befund | Lösung in 1.1 |
|---|---|---|---|
| +1000 Sternstaub | wirkt | Menü zeigt neuen Wert erst nach Bildschirmwechsel; Profil nicht als Test markiert | `profile.dust` (setzen/addieren, validiert), Menü wird sofort neu gezeichnet, Profil wird als **Testspielstand** markiert |
| Alles freischalten | wirkt | keine Rückmeldung, kein Rückgängig | `quick.unlockAll` mit Undo, Toast und Protokolleintrag |
| Max. Talente / Kodex füllen | wirkt | wie oben | `profile.talentsAll`, `profile.codex` (Anteil 0–1) |
| Dev-Profil zurücksetzen | wirkt | **ohne Bestätigung** | `quick.resetProgress` mit Bestätigungsdialog und Undo |
| +1 / +5 Stufen | wirkt | Stufen-Fenster stapelten sich, keine automatische Wahl | `level.up` mit Anzahl und optionaler Wahl über die echte Aufwertungslogik |
| Heilen, Gottmodus, +200 Glimmer | wirkt | Gottmodus-Knopf zeigte alten Zustand bis zum Neuöffnen | `player.heal`, `player.god`, `res.set` (jede Ressource frei setzbar) |
| Glyphe / Siegel / Relikt geben | wirkt | keine Grenzprüfung (6. Glyphe möglich), kein Entfernen | `glyph.add/set/remove`, `sigil.add/remove`, `relic.add/remove/offer` mit Grenzen und Konsistenzprüfung |
| Gegner / Elite / Wächter erzeugen | wirkt | Wächter ohne Gebietsbezug, keine Auswahl des Wächters | `enemy.spawn` (Typ, Anzahl, Elite, Affix), `boss.spawn` (Gebietswächter oder beliebiger), `boss.kill`, `enemy.clear` |
| Zu Gebiet springen | wirkt | Musik/Stimmung wechselte nicht | `stage.jump` ruft `onStageChange` auf |
| „Feuerschalen entzünden“ | **wirkungslos** | teleportierte den Spieler nur zur Schale; entzündet wurde nichts | `brazier.light` nutzt dieselbe Funktion wie das Spiel (`lightBrazier`) inkl. Relikt-Wahl |
| Ereignis auslösen | **unzuverlässig** | manipulierte den Zeitplan; manche Ereignisse kamen nie | `event.trigger` ruft die Direktor-Funktionen direkt auf (`triggerTimedEvent`, `triggerRingWave`, `spawnElite`) |
| Zeitlupe / Zeitraffer | wirkt | Zeitraffer begrenzt auf 6 Schritte/Frame, deshalb nur ~×2 statt ×4; keine Pause, keine Einzelschritte | `sim.pause`, `sim.speed` (×0,1–×8, fester Zeitschritt), `sim.step`, `sim.forward` |
| Zustand als JSON | wirkt | nicht durchsuchbar | Inspektor mit Abschnitten, Rohzustand-Suche, Protokoll |
| Autosave erzwingen | wirkt | – | `save.snapshot` / Snapshots mit Wiederherstellen |
| Framezeit-Graph | wirkt | nur Gesamtzeit, kein Aufschlüsseln | Leistungsmonitor: Simulation, Rendering, UI getrennt; FPS, p95, Objekte, Speicher, Ladezeiten, SW, Cache, Audio |
| Tastatureingaben im Panel | **Fehler** | Tippen in Eingabefeldern bewegte die Figur und öffnete die Pause (Escape) | `input.js` ignoriert Eingaben aus Formularfeldern |

### Weitere gefundene und behobene Fehler

- **Startbildschirm-Fehler (Spiel, seit 1.0):** Beim Start per Klick oder Tippen blieb der Tastatur-Listener des Startbildschirms aktiv. Danach sprang jedes Enter und jede **Leertaste (Sprint!)** zurück zum Titel, auch mitten in einer Reise. Der Listener wird jetzt beim Verlassen entfernt. Ein Regressionstest steht in `tests/e2e/smoke.mjs`.
- **Fortsetzen nicht bit-genau (Spiel):** Der Takt für das Entzünden der Feuerschalen lag in einem flüchtigen Feld (`_brTick`) und ging beim Speichern verloren. Fortgesetzte Reisen verliefen dadurch minimal anders als ununterbrochene. Die Systemprüfung hat das gefunden; das Feld heißt jetzt `brTick` und wird gespeichert.
- **Vorspulen ungenau:** Automatisch geschlossene Auswahlfenster zählten als Simulationsschritt, deshalb ergaben 30 s Vorspulen nur 29,9 s. Jetzt wird exakt die angeforderte Zeit simuliert.
- **Rückgängig ungenau:** Die Undo-Aktion selbst markierte den Lauf als verändert. Sie ist jetzt davon ausgenommen.

## 2. Architektur

```
src/dev/api.js          Aktionsregister (64 Aktionen) + DevAPI: Validierung, Bestätigung, Undo, Protokoll, Ereignisse
src/dev/invariants.js   Konsistenzprüfung eines Laufs nach jeder verändernden Aktion
src/dev/presets.js      Fortschrittsstufen (frisch, früh, mittel, spät, Endgame)
src/dev/monitor.js      Leistungsmessung, Zustandsbeobachtung, Inspektor-Abschnitte
src/dev/diagnostics.js  Vollständige Systemprüfung (isoliert)
src/save/validate.js    Spielstand-Validierung
src/ui/devcenter.js     Dashboard (nur Darstellung – jede Schaltfläche ruft api.exec)
```

Eine **Aktion** ist ein Objekt mit Kategorie, Bezeichnung, Beschreibung, Parameterschema (`int`, `num`, `enum`, `bool`, `str` mit Grenzen) und Voraussetzung (`needs: 'run' | 'menu'`). Dazu kommen Angaben, was sie verändert (`mutates: 'run' | 'profile' | 'both'`), eine optionale Bestätigungsfrage und die Funktion `run(ctx, args)`.

`api.exec(id, args)` läuft immer gleich ab und wirft nie eine Ausnahme:

1. Prüfen, ob die Aktion verfügbar ist (Reise aktiv? Menü?).
2. Eingaben validieren und normalisieren. Ungültige Werte erzeugen eine verständliche deutsche Fehlermeldung.
3. Bei destruktiven Aktionen `{ needsConfirm }` zurückgeben. Das UI zeigt dann den Bestätigungsdialog.
4. Snapshot von Profil, Lauf und Simulationszustand für **Rückgängig** anlegen (40 Stufen).
5. Aktion ausführen. Bei einem Fehler wird der Snapshot automatisch zurückgespielt, damit kein halber Zustand bleibt.
6. Profil als **Testspielstand** markieren (`testSave`, `testReason`) und den Lauf als `devTouched`. Danach die Konsistenzprüfung ausführen.
7. Protokolleintrag schreiben und ein `change`-Ereignis senden; das UI synchronisiert sich darüber automatisch.
8. Ergebnis `{ ok, msg, data, warnings }` zurückgeben.

Das Spiel stellt über `game.devHost` eine schmale **Host-Schnittstelle** bereit: `getRun`, `setRun`, `getProfile`, `setProfile`, `saveProfile`, `activeSlot`, `switchSlot`, `startRun` und `onStageChange`. Für Tests und die Systemprüfung gibt es mit `makeSandboxHost` einen Host ohne DOM. Deshalb laufen alle Aktionen auch unter Node (`tests/dev.test.js`).

Im Browser ist die Schnittstelle als `window.__dev` erreichbar, z. B. `__dev.exec('enemy.spawn', { type: 'brute', count: 20 })`.

## 3. Bereiche

| Tab | Inhalt |
|---|---|
| **Schnell** | Alles freischalten, Ressourcen maximieren, maximale Stufe, Endgame testen, neue Test-Reise, zufälliges Szenario (Seed), Fortschritt zurücksetzen, Test-Stand sichern, Rückgängig; Favoriten (Stern an jeder Aktion); letzte Ereignisse |
| **Zustand** | Live-Werte der Reise zum Antippen und Bearbeiten (Flamme, Glimmer, Stufe, Erfahrung, Neuwürfe, Verbannungen, Wiederbelebungen, Sprints, Düsternis, Gebietszeit) mit Hervorhebung bei Änderungen. Dazu ein Build-Editor (Stufe ±, Evolution, Entfernen), Relikte, Werte-Modifikatoren, Profil (Sternstaub, Düsternis, Laternen, Sterne, Erfolge, Kodex) |
| **Inhalte** | Durchsuchbarer Katalog aller Glyphen, Siegel, Relikte, Gegner, Wächter, Gebiete, Laternen und Ereignisse mit Direktaktion. Außerdem Gebietssprung, Gegner/Wächter/Truhen/Pickups/Ereignisorte erzeugen und Reise beenden |
| **Simulation** | Pause/Fortsetzen, 1/10/60 Einzelschritte, Zeitfaktor ×0,1–×8, Vorspulen 10 s – 5 min (Autopilot, automatische Wahlen, Konsistenzprüfung danach). Außerdem Ereignisse auslösen, Feuerschalen, Mitternacht, Seed setzen und Live-Parameter (Spawnrate, Gegnerleben, erlittener/eigener Schaden, Erfahrung) |
| **Inspektor** | Profil, Ressourcen, aktive Systeme, Fortschrittsbedingungen, laufende Ereignisse, aktive Objekte, Berechnungen (`computeStats`). Dazu Rohzustand-Suche und ein Protokoll (Aktionen, Fehler, Warnungen, Spielereignisse, Zustandsänderungen) mit Filter und Export |
| **Leistung** | Frame-Graph (Simulation/Rendering/UI gestapelt), FPS, Ø/p95/max, Schritte pro Frame, Objekte, Grafikqualität, Auflösung, Ladezeiten (Navigation Timing), Boot-Zeit, JS-Speicher (nur Chromium, sonst „nicht verfügbar“), Speicherplatz, Service-Worker-Status, Caches mit Eintragszahl, Audio-Engine, Online-Status |
| **Spielstände** | Test-Slots (aktivieren, duplizieren, prüfen, Rohdaten, löschen), reguläre Slots **nur lesend** (als Test-Kopie übernehmen, prüfen), Snapshots, Fortschrittsstufen, Export/Import (Datei, Zwischenablage, Text), Migrationstest, Suche nach beschädigten Ständen, Werkseinstellungen (nur Entwickler-Namensraum) |
| **Prüfung** | Vollständige Systemprüfung mit Fortschrittsanzeige und Bericht als JSON oder Markdown |

## 4. Schutz der regulären Spielstände

- Der Entwicklermodus arbeitet im Namensraum `emberwake.dev.*`, die Systemprüfung in `emberwake.diag.*`.
- `devWrite()` verweigert jeden Schreibzugriff außerhalb des aktiven Nicht-Regulär-Namensraums. `withNamespace()` verweigert den regulären Namensraum.
- Reguläre Stände werden nur über `readRegularSlot()` gelesen; sie lassen sich als **Kopie** in einen Test-Slot übernehmen.
- Jeder durch Entwicklerwerkzeuge veränderte Stand trägt `testSave: true` und einen Grund. Titel und Ergebnisbildschirm zeigen dann **TESTSPIELSTAND**.
- Die Systemprüfung bildet vor und nach dem Lauf einen Fingerabdruck aller regulären Schlüssel. Weichen sie voneinander ab, ist die Prüfung fehlgeschlagen.

## 5. Vollständige Systemprüfung

Status je Prüfung: **Bestanden / Warnung / Fehlgeschlagen / Nicht überprüfbar**.

| Bereich | Beispiele |
|---|---|
| Spielengine | Determinismus (gleicher Seed = gleicher Ablauf), Fortsetzen nach Speichern bit-genau, 3 min Autopilot ohne Inkonsistenz |
| Ressourcen | Erfahrung → Stufenaufstieg, Heilung begrenzt, Glimmer, Händler |
| Progression | Stufenkurve, Feuerschale → Relikt, Mitternacht → Wächter → Morgendämmerung → Pfad |
| Freischaltungen | Ergebnis einer Reise → Sternstaub, Laternen, Düsternis, Erfolge |
| Speicherstände | Export/Import-Rundreise, Prüfsumme erkennt Manipulation, Migration v0/v1 → aktuell, beschädigte Stände |
| Ereignisse | Goldschatten, Flut, Sternenfall, Ringwelle, Elite, Händler, Schrein |
| Entwicklerfunktionen | **jede** der 64 Aktionen in einer Sandbox, inkl. Rückgängig |
| Benutzeroberfläche, Audio, Offline | DOM-Zustand, AudioContext, Service Worker, Precache vollständig (offline: Kerndateien) |
| Isolation | reguläre Stände unverändert, Diagnose-Namensraum aufgeräumt |

Prüfungen, die nur im Browser möglich sind, melden unter Node „Nicht überprüfbar“. Die niedrige Bildwiederholrate eines Headless-Browsers erscheint ehrlich als Warnung.

## 6. Tests

- `npm test` umfasst `tests/dev.test.js` mit 16 Tests. Sie decken Validierung, jede Aktionsgruppe, Undo, Integrität regulärer Stände und die Systemprüfung ab. Ein Test stellt sicher, dass **jede** registrierte Aktion getestet wird.
- `npm run e2e:dev [URL] [--mobile]` steuert das Dashboard im echten Browser (Desktop oder iPhone 13). Geprüft werden Tabs, Wert-Editor → Spielzustand → HUD, Build-Editor, Pause/Einzelschritt/Zeitfaktor/Vorspulen, Wächter + Rückgängig, Bestätigungsdialog, Snapshot, Inspektor, Leistung, Systemprüfung ohne Fehlschlag, Neustart-Persistenz, unveränderter regulärer Stand und regulärer Modus ohne Werkzeuge.
