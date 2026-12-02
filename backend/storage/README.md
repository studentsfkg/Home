# Storage-Backend: Backblaze B2 (Fotos) + MEGA (Archiv) + Supabase (DB/Auth)

Gewählte Lösung **ohne Kreditkarte**, insgesamt **30 GB gratis**:

| Baustein | Zweck | Gratis | Karte? | Zugriff für den Agenten |
|---|---|---|---|---|
| **Supabase** | Datenbank + Login | 1 GB | nein | Arena-Connector (verbunden) |
| **Backblaze B2** | Fotos (schnell, direkte Bild-URLs) | 10 GB | nein | GitHub-Brücke `b2-storage.yml` (rclone) |
| **MEGA** | Archiv / Backups | 20 GB | nein | GitHub-Brücke `mega-storage.yml` (MEGAcmd) |

## Architektur
```
Website (HTTPS, GitHub Pages)
   ├── Datenbank/Login ──────────────► Supabase (Connector-Zugriff)
   ├── Fotos anzeigen  <img src> ─────► Supabase Edge Function (presigned GET) ──► B2 (PRIVATE bucket)
   ├── Fotos hochladen ──► Supabase Edge Function (presigned PUT) ──► B2 (Schlüssel serverseitig)
   └── Archiv/Backups ────────────────► MEGA (über die GitHub-Brücke)

WICHTIG: Der B2-Bucket ist PRIVATE (nicht public). Ein public Bucket würde bei Backblaze
eine Karte/kleine Gebühr verlangen. Private ist gratis ohne Karte. Die Fotos werden über
kurz gültige, signierte Links (presigned URLs) angezeigt, die eine Supabase Edge Function
erzeugt. So bleibt der Schlüssel serverseitig und es fällt keine Karte an.
```

## Die zwei Brücken (Agent-Zugriff)
Beide nur manuell startbar (`workflow_dispatch`), laufen auf GitHub-Runnern mit freiem Internet.

### B2 (rclone, nativer B2-Backend)
`{bucket}` wird automatisch durch den echten Bucket-Namen ersetzt (aus dem Secret `B2_BUCKET`,
bleibt in den Logs maskiert). Getestet am 02.12.2026: `lsd` ✓, `copy` (Upload) ✓, `purge` (Löschen) ✓.
```bash
gh workflow run b2-storage.yml --ref main -f command='lsd b2:'
gh workflow run b2-storage.yml --ref main -f command='ls b2:{bucket}'
gh workflow run b2-storage.yml --ref main -f command='copy bild.jpg b2:{bucket}/fotos/'
gh workflow run b2-storage.yml --ref main -f command='size b2:{bucket}'
gh workflow run b2-storage.yml --ref main -f command='sync ./fotos b2:{bucket}/fotos/'
```
Secrets: `B2_KEY_ID`, `B2_APP_KEY`, `B2_BUCKET`.

### MEGA (MEGAcmd)
Getestet am 02.12.2026: Login ✓, `df` ✓ (20 GB frei), `mkdir /archiv` ✓, `ls` ✓.
Der Ordner `/archiv` ist bereits angelegt.
```bash
gh workflow run mega-storage.yml --ref main -f command='df'
gh workflow run mega-storage.yml --ref main -f command='put backup.zip /archiv/'
gh workflow run mega-storage.yml --ref main -f command='ls /archiv'
gh workflow run mega-storage.yml --ref main -f command='export /archiv/backup.zip'
```
Secrets: `MEGA_EMAIL`, `MEGA_PASSWORD` (optional `MEGA_2FA`).

Ergebnis lesen:
```bash
gh run list --workflow=b2-storage.yml --limit 1
gh run view <RUN_ID> --log
```

## Frontend: Fotos anzeigen (B2, PRIVATE bucket + presigned GET)
Weil der Bucket privat ist, gibt es keine offenen Bild-URLs. Stattdessen erzeugt eine
**Supabase Edge Function** (`b2-view`) einen kurz gültigen signierten Link (presigned GET)
und leitet das Bild darauf um (HTTP 302). Die Website nutzt diese Function-URL als `<img src>`:

```
https://<projekt>.supabase.co/functions/v1/b2-view?key=<uuid>.jpg
   └─► 302 Redirect ─► signierte B2-URL (läuft nach 1 h ab) ─► Bild
```
Der Key ist genau der `image_path` aus der Datenbank (`<UUID>.<jpg|png|webp>`).

Helfer-Beispiel (Werte nach Setup einsetzen):
```js
// assets/storage.js (Beispiel)
(function (global) {
  var VIEW_FN = "https://<projekt>.supabase.co/functions/v1/b2-view";
  function fotoUrl(key) {
    return VIEW_FN + "?key=" + encodeURIComponent(String(key).replace(/^\//, ""));
  }
  global.FKGStorage = { fotoUrl: fotoUrl };
})(window);
```
Vorteil: stabile Bild-URLs, kein Schlüssel im Browser, keine Karte nötig.
(B2-Download-Traffic: 30 GB/Monat gratis = 10 GB Speicher × 3; für eine Schul-Website genug.)

## Frontend: Fotos hochladen (Edge Function `b2-upload`)
Damit Schüler Fotos hochladen können, ohne dass der B2-Schlüssel im Browser landet,
nimmt die **Supabase Edge Function** `b2-upload` das Foto als `multipart/form-data`
(Feld `file`) entgegen und legt es selbst im B2-Bucket ab (native B2-API, kein S3-SDK).

- Der Dateiname wird **immer serverseitig** als `<UUID>.<jpg|png|webp>` erzeugt (passt zum DB-Constraint).
- Geprüft wird: Typ JPG/PNG/WebP (auch per Datei-Header/Magic Bytes), Größe max. 3 MB.
- Antwort: `{ "key": "<uuid>.<ext>" }`. Diesen Key trägt der Browser als `image_path` in die DB ein.
- Der B2-Schlüssel bleibt serverseitig; der Browser sieht ihn nie.

```js
const form = new FormData();
form.append("file", file);
const { data, error } = await db.functions.invoke("b2-upload", { body: form });
// data.key  ->  image_path für den DB-Eintrag
```

## Die vier Edge Functions (gebaut, getestet, deployed)
Alle liegen unter `supabase/functions/` und sind als **ACTIVE** deployed (02.12.2026):

| Function | Aufgabe | Zugriff |
|---|---|---|
| `b2-upload` | Foto entgegennehmen → B2 | öffentlich (nur Foto-Upload) |
| `b2-view` | Foto ausliefern (302 auf signierte B2-URL, 1 h gültig) | öffentlich nur freigegebene ≤ 90 Tage; Admin sieht alle |
| `b2-delete` | Foto löschen (alle Versionen) | nur Admin (Login) |
| `b2-cleanup` | Aufräumen: abgelehnte > 14 Tage + verwaiste Fotos > 24 h | Cron, per `x-cleanup-secret` |

`b2-view` und `b2-delete` bilden die RLS-Regeln der Datenbank nach (freigegeben + 90 Tage
bzw. Admin-UID). Der stündliche Cron-Job `fundgrube-cleanup-hourly` wurde per Migration
`20261202092140_fundgrube_cleanup_to_b2.sql` auf `b2-cleanup` umgestellt.

**Lokaler Test** (ohne Netz, mit Mock-B2 + Mock-Supabase): **38 PASS / 0 FAIL**.
```bash
deno run -A backend/storage/tests/b2-functions.test.ts
```
Zusätzlich ist der echte B2-API-Weg über die GitHub-Brücke grün getestet
(`b2-storage.yml -f api_test=true`): **7 PASS / 0 FAIL** (authorize → list → download-auth →
upload → download → list versions → delete).

**Live-Test der deployed Functions** gegen den echten B2-Speicher (mit den Supabase-Secrets):
```bash
gh workflow run b2-storage.yml --ref main -f edge_test=true
```
Ergebnis am 02.12.2026: **7 PASS / 0 FAIL** — echtes Foto über `b2-upload` hochgeladen,
Fake-Bild abgelehnt, Freigabe-/Login-/Secret-Schutz geprüft, Testfoto wieder entfernt.
Damit ist bestätigt, dass `B2_KEY_ID`/`B2_APP_KEY` in Supabase funktionieren.

**End-to-End-Test der öffentlichen Anzeige** (freigegebener DB-Eintrag + echtes B2-Foto):
```bash
gh workflow run b2-storage.yml --ref main -f e2e_test=true -f e2e_key="<uuid>.jpg"
```
Ergebnis am 02.12.2026: **4 PASS / 0 FAIL** — `b2-view` liefert für ein freigegebenes Foto
einen 302 auf die signierte B2-URL, und diese URL liefert das echte JPEG (Status 200).
Danach Testfoto + DB-Eintrag entfernt; Bucket und Tabelle wieder leer (0 Dateien / 0 Einträge).

## Sicherheit
- Schlüssel nur in GitHub-Secrets bzw. Supabase-Secrets, nie im Repo/Browser/Chat.
- B2-Application-Key nur auf den Foto-Bucket beschränkt.
- MEGA-Archiv-Konto mit starkem Passwort (2FA optional; dann TOTP-Automatik nötig).

## Status / nächste Schritte
1. ✅ Nutzer hat B2- + MEGA-Konto angelegt, 5 GitHub-Secrets gesetzt, PR #9 gemergt (02.12.2026).
2. ✅ Brücken getestet: B2 Lesen/Schreiben/Löschen, MEGA Login/`df`/`mkdir`/`ls` — alles erfolgreich.
3. ✅ Foto-Weg gebaut: Edge Functions `b2-upload`, `b2-view`, `b2-delete`, `b2-cleanup`
   (38 lokale Tests grün, alle ACTIVE deployed), Fundsachen-Frontend umgestellt, Cron umgestellt.
   B2-API-Test über die Brücke: 7/7 grün. Bucket `fkg-students-fotos`, Endpoint `s3.eu-central-003.backblazeb2.com`.
4. ✅ `B2_KEY_ID` + `B2_APP_KEY` sind in Supabase gesetzt (02.12.2026). Live-Test der Edge
   Functions gegen echtes B2: **7/7 grün** (Foto hochgeladen → Schutz geprüft → wieder entfernt).
   `B2_BUCKET`, `B2_ENDPOINT`, `FUNDGRUBE_ADMIN_ID` waren schon gesetzt.
5. ✅ PR #11 gemergt (02.12.2026), GitHub Pages live mit B2. Öffentliche Foto-Anzeige zusätzlich
   end-to-end automatisiert getestet (4/4 grün). Optional: kurzer Sicht-Test auf der Website
   (Formular: Foto hochladen → im Admin-Bereich freischalten → öffentlich ansehen → wieder löschen).
