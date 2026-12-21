# Design – Emberwake

## 1. Konzeptphase

Vor der Umsetzung wurden zehn Konzepte entwickelt und nach acht Kriterien bewertet (1–5, Spielspaß und Wiederspielwert doppelt gewichtet, max. 50 Punkte).

| # | Konzept | Kurzbeschreibung | Spaß ×2 | Wiederspiel ×2 | Originalität | Langzeit | Grafik | Machbarkeit | Mobil | Erweiterbar | Σ |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | **Letzte Laterne** | Survivor-Roguelite, Licht = Reichweite & Leben | 5 | 5 | 4 | 5 | 5 | 4 | 5 | 5 | **48** |
| 2 | Gezeitengarten | Gartenbau-Puzzle mit Ebbe/Flut | 3 | 3 | 4 | 4 | 4 | 4 | 5 | 4 | 37 |
| 3 | Signalfeuer | Turmverteidigung auf Inselketten | 4 | 4 | 2 | 4 | 3 | 4 | 4 | 4 | 37 |
| 4 | Uhrwerkherz | Zeitschleifen-Dungeon, Züge zurückspulen | 4 | 4 | 5 | 3 | 3 | 3 | 4 | 3 | 37 |
| 5 | Sternenfischer | Physik-Angelspiel im Kosmos | 3 | 3 | 4 | 3 | 5 | 4 | 5 | 3 | 36 |
| 6 | Geisterkarawane | Karten-Roguelike mit Routenplanung | 4 | 5 | 3 | 4 | 3 | 4 | 5 | 5 | 42 |
| 7 | Kolonie im Moos | Insekten-Aufbaustrategie, Echtzeit | 4 | 4 | 3 | 5 | 4 | 2 | 3 | 5 | 38 |
| 8 | Tintenritter | Zeichnen-statt-Kämpfen-Action | 4 | 3 | 5 | 3 | 4 | 2 | 4 | 3 | 35 |
| 9 | Wetterwächter | Wetter-Gott-Sandbox mit Dörfern | 3 | 3 | 4 | 3 | 4 | 3 | 4 | 4 | 34 |
| 10 | Echolot | Erkundung im Dunkeln per Schall | 3 | 3 | 5 | 2 | 4 | 4 | 4 | 3 | 34 |

**Entscheidung:** Konzept 1, angereichert mit der Routenplanung aus Konzept 6 (Pfadwahl mit Nacht-Modifikatoren) und dem Hell/Dunkel-Spiel aus Konzept 10 (Gegner jenseits des Lichts sind nur als Augen sichtbar).

**Warum:** Survivor-Roguelites sind sofort verständlich (nur Bewegen) und bieten trotzdem enorme Build-Tiefe – ideal für Touch. Die Licht-Mechanik macht das Genre eigenständig: Licht ist Reichweite, Sicht, Ressource und Thema zugleich. Und sie ist ein Geschenk für die Grafik: Lightmaps, Schatten und glühende Partikel bilden die visuelle Identität.

## 2. Designsäulen
1. **Licht ist alles.** Glyphen treffen nur, was im Licht ist. Licht wächst mit Siegeln und Relikten, schrumpft durch Löschschatten und Finsternis. Positionierung zählt.
2. **Sekunden zum Verstehen, Stunden zum Meistern.** Nur Bewegung + Sprint. Tiefe entsteht über Builds, Resonanzen, Relikt-Regeln, Ereignis-Entscheidungen.
3. **Entscheidungen statt Wartezeit.** Keine Timer zum Abwarten, kein Grind: jede Reise gibt Sternstaub proportional zum Fortschritt; Freischaltungen kommen über Taten und Entdeckungen.
4. **Ein Ort, der lebt.** Jedes Gebiet hat eigene Farben, Geräusche, Musik, Hindernisse, Gegner, Geheimnisse.

## 3. Schleifen
- **Sekunden:** ausweichen, Glut aufsammeln, sprinten.
- **Minuten (Gebiet ≈ 3 min):** Feuerschalen entzünden (jede: Relikt-Wahl + Heilung, aber stärkere Wellen), Ereignisse nutzen, Mitternacht erreichen, Wächter besiegen, Morgendämmerung, Riss, Pfadwahl.
- **Reise (≈ 15–20 min):** Build über 5 Gebiete aufbauen, Evolutionen erreichen, die Hohle Sonne besiegen; danach optional Endlosmodus.
- **Meta (Stunden):** Konstellation ausbauen, Laternen befreien, Kodex füllen, Düsternis-Stufen besiegen, Tägliches Omen.

## 4. Systeme und ihre Verknüpfungen
- **Glyphen ↔ Siegel ↔ Evolution:** Jede Glyphe hat ein Partnersiegel. Glyphe auf Stufe 6 + Siegel = Evolution beim nächsten Stufenaufstieg oder in einer großen Truhe.
- **Resonanzen:** Zwei Glyphen desselben Elements schalten einen Bonus frei (z. B. *Flamme*: brennende Schatten explodieren). Die Kartenwahl zeigt eine Vorschau.
- **Relikte** ändern Regeln (z. B. *Gewitterglas*: Sprinten entlädt einen Blitzring; *Herz der Leere*: verflucht, aber mächtig). Feuerschalen bieten Relikt-Wahlen, der Händler verkauft sie.
- **Glimmer** (Laufwährung) → Mottenhändler. **Sternstaub** (Meta) → Konstellation.
- **Mitternacht & Feuerschalen:** Der Wächter erscheint erst, wenn alle Schalen brennen *und* Mitternacht erreicht ist; nach 5:30 erzwingt die Nacht ihn. Wer schnell entzündet, bekommt mehr Kämpfe und mehr Belohnung.
- **Pfadmodifikatoren:** Ruhige Nacht, Blutmond, Sternennacht, Goldene Nacht, Tiefes Dunkel, Schwarm – Risiko und Belohnung abwägen.

## 5. Geheimnisse und Entdeckungen
- Gefangene Laternen in Archiv, Hain und Uhrwerk – befreien schaltet neue Charaktere frei.
- Drei versunkene Glocken im Archiv: alle läuten → geheimes Relikt *Glöcknerspiel* und die Laterne *Glöckner*.
- Der Mondbrunnen im Moor, Goldschatten, Sternenfall, verfluchte Relikte am Blutschrein.
- 12 Erinnerungen erzählen die Geschichte der Laternen.

## 6. Schwierigkeit und Balance
Balance wird headless mit einem Bot geprüft (`npm run simulate`). Zielwerte (Version 1.0):
- Ohne Talente: Bot erreicht im Schnitt Gebiet 2–3, gewinnt praktisch nie.
- Mittlere Talente (Stufe 3): etwa die Hälfte der Bot-Reisen siegt.
- Volle Talente, Düsternis 5: Bot gewinnt fast immer; Düsternis 10: Bot gewinnt ca. jede vierte Reise → echtes Endgame.

## 7. Audiovisuelle Identität
- **„Tinte & Glut“:** tiefe Violett-/Indigo-Schatten, warmes Bernsteinlicht, Gold-Ornamente in der UI, Cinzel-Versalien als Titelschrift.
- Gegner sind Silhouetten mit leuchtenden Augen – außerhalb des Lichts sieht man nur die Augen.
- Musik: generativ je Gebiet (Tonart, Skala, Tempo), Intensität folgt der Gegnerdichte, eigene Boss-, Sieg- und Niederlagen-Stimmung.
