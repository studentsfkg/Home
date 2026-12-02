# Spiele

Bereich für Browser-Spiele auf FKG Students. Aktuell gibt es **Schach** – wahlweise
gegen den Computer (offline) oder online zu zweit per 6-stelligem Spielcode
(mit wählbarer Bedenkzeit, ohne Namen oder Freitext).

```
Spiele/
├── index.html          Übersicht aller Spiele
└── Schach/
    ├── index.html      Die Spielseite
    ├── style.css       Aussehen (Brett, Figuren, Bedienelemente)
    ├── app.js          Oberfläche: Brett zeichnen, Züge annehmen, Dialoge
    ├── online.js       Online-Client (Polling, Sitzung im localStorage)
    ├── engine.js       Der Bot (Suche + Bewertung)
    ├── worker.js       Rechnet den Bot-Zug in einem eigenen Thread
    ├── pieces.js       Vier Figuren-Darstellungen
    ├── design.js       Brett-Vorlagen, eigene Farben, Speichern im Browser
    ├── vendor/         chess.js (Regelprüfung, BSD-Lizenz)
    └── tests/          Engine- und Oberflächentests
```

## Wie es zusammenarbeitet

1. **Regeln** macht `vendor/chess.js`. Die Bibliothek prüft jeden Zug und kennt
   Rochade, En passant, Umwandlung, Patt, Zugwiederholung und die 50-Züge-Regel.
   Sie ist mitgeliefert (nicht von einem CDN geladen), damit die Seite offline läuft.
2. **Der Bot** steht in `engine.js`. Er sucht mit Negamax und Alpha-Beta,
   sortiert Züge vor, rechnet Schlagfolgen zu Ende (Quiescence) und bewertet
   Material und Feldqualität. Jede Stufe hat ein festes Zeitbudget.
3. **Der Worker** (`worker.js`) hält die Seite bedienbar, während der Bot rechnet.
   Falls ein Browser keine Modul-Worker kann, rechnet `app.js` ersatzweise selbst.
4. **Das Design** (`design.js`, `pieces.js`) schreibt Farben als CSS-Variablen.
   Gespeichert wird ausschließlich im `localStorage` des Browsers.

## Schwierigkeitsstufen

| Stufe | Name | Suchtiefe | Denkzeit | Besonderheit |
|---|---|---|---|---|
| 1 | Anfänger | 1 | 0,7 s | spielt oft zufällig, übersieht Figuren |
| 2 | Leicht | 2 | 1,0 s | leichte Ungenauigkeiten |
| 3 | Mittel | 3 | 1,6 s | rechnet Schlagfolgen zu Ende |
| 4 | Schwer | 4 | 2,6 s | keine Zufallszüge |
| 5 | Fortgeschritten | 6 | 4,2 s | tiefste Suche |

Die Tiefe ist eine Obergrenze: wird das Zeitbudget knapp, gilt das Ergebnis der
letzten vollständig gerechneten Tiefe. Stufe 4 schlägt Stufe 1 zuverlässig
(im Test nach 27 Halbzügen matt).

### Mindest-Denkzeit

Der Bot wartet **immer mindestens zwei Sekunden**, bevor er seinen Zug ausführt –
auch wenn er schon nach wenigen Millisekunden fertig ist. Grund: ein sofortiger
Gegenzug wirkt hektisch und man übersieht den eigenen Zug.

Umgesetzt ist das in `app.js` über `MIN_BOT_MS = 2000`. Die Engine selbst bleibt
schnell (wichtig für die Tests); aufgefüllt wird nur die Wartezeit danach.
Während der Wartezeit bleibt `thinking` gesetzt, die Anzeige läuft weiter und
es kann niemand ziehen. Ein Abbruch (neues Spiel, Zug zurück) wird auch während
der Wartezeit erkannt.

Die Tabelle oben nennt die **Rechenschritte**. Stufe 1 und 2 brauchen dadurch
rund 2,0 s, Stufe 3 rund 2,0 s, Stufe 4 rund 2,6 s und Stufe 5 rund 4,2 s.
Die **Tipp-Funktion** hat keine Mindestzeit – sie ist eine Hilfe für den Spieler
und soll schnell antworten.

## Eigenes Design

* **Brett:** 23 Vorlagen in drei Gruppen oder ganz eigene Farben für helle
  Felder, dunkle Felder und die Markierung des letzten Zuges.

  | Gruppe | Vorlagen |
  |---|---|
  | Holz & Natur | Klassisch, Grün, Wald, Sand, Blau, Schiefer |
  | Bunt | Smaragd, Minze, Türkis, Ozean, Eis, Lavendel, Aubergine, Rosé, Koralle, Feuer, Weinrot, Bernstein |
  | Dunkel & Kontrast | Dunkel, Mitternacht, Neon, Kohle, Kontrast |

  Jede Vorlage bringt eine passende Farbe für die Zugmarkierung mit. Im Panel
  zeigt ein kleines Brettmuster die beiden Feldfarben und ein Streifen darunter
  die Markierungsfarbe.

  Alle Vorlagen sind auf Lesbarkeit geprüft: hell und dunkel unterscheiden sich
  deutlich, und beide Figurenfarben bleiben auf beiden Feldern erkennbar
  (Kontrastprüfung über die relative Leuchtdichte).
* **Figuren:** vier Stile – *Klassisch* und *Modern* sind selbst gezeichnetes SVG,
  *Symbole* nutzt Unicode-Zeichen, *Buchstaben* zeigt K/D/T/L/S/B.
  Füllung und Kontur lassen sich für Weiß und Schwarz getrennt wählen.

Voreingestellt ist *Klassisch*, weil es ohne besondere Schriftart auf jedem
Gerät gleich aussieht.

Die Zugliste nutzt deutsche Kurznotation (S, L, T, D statt N, B, R, Q).

## Tests

```bash
# Bot-Logik, braucht nur Node (läuft rund 100 Sekunden)
node Spiele/Schach/tests/engine.test.mjs

# Oberfläche im nachgebauten Browser, braucht einmalig: npm install jsdom
node Spiele/Schach/tests/ui.test.mjs
```

* `engine.test.mjs` – 26 Prüfungen: Regelkenntnis, Mattsuchen, Schlagzüge,
  Patt, Umwandlung, Zeitbudget, komplette Partie Stufe 4 gegen Stufe 1.
* `ui.test.mjs` – 151 Prüfungen: Brett aufbauen, Züge per Tippen, Rochade,
  En passant, Umwandlungs-Dialog, Matt-Erkennung, Aufgeben mit Rückfrage,
  Zug zurücknehmen, alle 23 Brett-Vorlagen und ihre Gruppen, alle Figuren-Stile,
  Abbruch während der Bot denkt, die Mindest-Denkzeit von zwei Sekunden
  (gemessen auf Stufe 1, 2 und 4) und der Rückfall ohne Web-Worker.

## Lizenzen

* `vendor/chess.js` – chess.js 1.4.0, BSD-2-Clause, © Jeff Hlywa.
  Vollständiger Text in `vendor/chess.js.LICENSE`.
* Alle übrigen Dateien und die gezeichneten Figuren sind eigene Arbeit.

## Offline

`sw.js` im Hauptverzeichnis nimmt alle Schach-Dateien in den Cache auf.
Nach dem ersten Laden funktioniert das Spiel ohne Internet.
Bei Änderungen an diesen Dateien die `CACHE_NAME`-Version in `sw.js` erhöhen.
