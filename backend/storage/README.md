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
https://<projekt>.supabase.co/functions/v1/b2-view?key=fotos/bild.jpg
   └─► 302 Redirect ─► signierte B2-URL (läuft z. B. nach 1 h ab) ─► Bild
```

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

## Frontend: Fotos hochladen (Presign über Supabase)
Damit Schüler Fotos hochladen können, ohne dass der B2-Schlüssel im Browser landet,
erzeugt eine **Supabase Edge Function** eine kurz gültige Upload-URL (presigned PUT).
Wichtig für B2: `forcePathStyle: true` im S3-Client.

Skizze (wird gebaut, sobald die B2-Secrets existieren):
```js
// supabase/functions/b2-upload/index.ts
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
// S3Client({ region: B2_REGION, endpoint: B2_ENDPOINT, forcePathStyle: true,
//            credentials: { accessKeyId: B2_KEY_ID, secretAccessKey: B2_APP_KEY } })
// -> getSignedUrl(s3, new PutObjectCommand({ Bucket, Key, ContentType }), { expiresIn: 900 })
```
Der Browser lädt die Datei dann direkt per PUT zu B2 hoch; angezeigt wird sie über die `b2-view`-Function (presigned GET, siehe oben).

## Sicherheit
- Schlüssel nur in GitHub-Secrets bzw. Supabase-Secrets, nie im Repo/Browser/Chat.
- B2-Application-Key nur auf den Foto-Bucket beschränkt.
- MEGA-Archiv-Konto mit starkem Passwort (2FA optional; dann TOTP-Automatik nötig).

## Status / nächste Schritte
1. ✅ Nutzer hat B2- + MEGA-Konto angelegt, 5 GitHub-Secrets gesetzt, PR #9 gemergt (02.12.2026).
2. ✅ Brücken getestet: B2 Lesen/Schreiben/Löschen, MEGA Login/`df`/`mkdir`/`ls` — alles erfolgreich.
3. ⏳ Foto-Upload bauen: Edge Functions `b2-view` + `b2-upload`. Dafür braucht der Agent:
   - den **B2-Endpoint** (z. B. `s3.eu-central-003.backblazeb2.com`, steht im Backblaze-Dashboard beim Bucket)
   - den **exakten Bucket-Namen** (in den Logs maskiert)
   - die B2-Zugangsdaten als **Supabase-Secrets** (`B2_KEY_ID`, `B2_APP_KEY`, `B2_BUCKET`, `B2_ENDPOINT`)
     — setzt der Nutzer selbst im Supabase-Dashboard, damit die Schlüssel nie in den Chat gelangen.
