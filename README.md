# FKG Students

Die digitale Schülerplattform des Friedrich-Koenig-Gymnasiums Würzburg –
ein inoffizielles Schülerprojekt. Live: **https://fkgstudents.dpdns.org**

## Was ist drin?

| Bereich | Beschreibung |
|---|---|
| Startseite | Überblick + Schnellzugriff (`index.html`) |
| Streitschlichter | Infos, Aufgaben und vertrauliches Kontaktformular |
| Stundenpläne | Wochenpläne pro Klasse (Daten: `stundenplaene.json`) |
| Mensaplan | Wochenangebot der Mensa (noch fest im HTML) |
| Fundsachen | Fundmeldungen mit Foto, Moderation, öffentliche Fundgrube |
| Schülerzeitung | Beiträge mit Redaktionssystem, automatischem Ablauf |
| Einstellungen | Persönliches Design (Farben, Schriftgröße, …) |
| Impressum / Datenschutz | Rechtliche Seiten – **Platzhalter noch ausfüllen!** |

## Technik

- Statisches HTML/CSS/JavaScript, kein Build-Schritt
- PWA: `manifest.webmanifest` + Service Worker (`sw.js`, Offline-Seite)
- Zentrale Navigation + Theme: `assets/navigation.js`, `assets/theme.js`
- Backend: Supabase (Datenbank, Auth, Storage, Edge Functions) –
  Details und Bauplan siehe [`supabase/README.md`](supabase/README.md)
- Hosting: GitHub Pages vom Branch `main`, Domain über `CNAME`

## Lokal entwickeln

Einfach einen statischen Server im Repo-Ordner starten, z. B.:

```bash
python3 -m http.server 8080
```

Danach http://localhost:8080 öffnen. Die Supabase-Anbindung funktioniert
auch lokal (Publishable Key ist öffentlich by design).

## Veröffentlichen

Push auf `main` → GitHub Pages baut automatisch neu.

**Wichtig:** Bei Änderungen an Dateien, die der Service Worker cached
(z. B. `assets/navigation.js`), die `CACHE_NAME`-Version in `sw.js`
hochzählen, sonst sehen Besucher die alte Version.

## Admin-Bereiche

Alle über den Hash `#admin` auf der jeweiligen Seite erreichbar:

- `/Streitschlichter/Kontakt/#admin` – Posteingang (Rolle: `message_admins`)
- `/Schulleben/Fundsachen/#admin` – Fundmeldungen prüfen (Admin-UUID)
- `/Sch%C3%BClerzeitung/#admin` – Redaktion (Rolle: `schulnews_editors`)

Konten werden im Supabase-Dashboard angelegt (Signup ist deaktiviert).

## Offene To-dos

- [x] Platzhalter in `Impressum/` und `Datenschutz/` durch echte Angaben
      ersetzen und die Warn-Kästen entfernen
- [ ] Stundenpläne für weitere Klassen pflegen (aktuell nur 9a)
- [ ] Mensaplan aus dem HTML in eine editierbare Datei/Tabelle auslagern
- [ ] Aufräumen: leere Tabelle `schoolnews_articles`, Bucket `schulnews`
