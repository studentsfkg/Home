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
   ├── Fotos anzeigen  <img src> ─────► Backblaze B2 (public bucket, optional Cloudflare-CDN)
   ├── Fotos hochladen ──► Supabase Edge Function (presign) ──► B2 (Schlüssel serverseitig)
   └── Archiv/Backups ────────────────► MEGA (über die GitHub-Brücke)
```

## Die zwei Brücken (Agent-Zugriff)
Beide nur manuell startbar (`workflow_dispatch`), laufen auf GitHub-Runnern mit freiem Internet.

### B2 (rclone, nativer B2-Backend)
```bash
gh workflow run b2-storage.yml -f command='lsd b2:'
gh workflow run b2-storage.yml -f command='ls b2:fkg-fotos'
gh workflow run b2-storage.yml -f command='copy bild.jpg b2:fkg-fotos/fotos/'
gh workflow run b2-storage.yml -f command='size b2:fkg-fotos'
gh workflow run b2-storage.yml -f command='sync ./fotos b2:fkg-fotos/fotos/'
```
Secrets: `B2_KEY_ID`, `B2_APP_KEY`, `B2_BUCKET`.

### MEGA (MEGAcmd)
```bash
gh workflow run mega-storage.yml -f command='df'
gh workflow run mega-storage.yml -f command='mkdir /archiv'
gh workflow run mega-storage.yml -f command='put backup.zip /archiv/'
gh workflow run mega-storage.yml -f command='ls /archiv'
gh workflow run mega-storage.yml -f command='export /archiv/backup.zip'
```
Secrets: `MEGA_EMAIL`, `MEGA_PASSWORD` (optional `MEGA_2FA`).

Ergebnis lesen:
```bash
gh run list --workflow=b2-storage.yml --limit 1
gh run view <RUN_ID> --log
```

## Frontend: Fotos anzeigen (B2)
Öffentliche B2-URL (public bucket): `https://f<cluster>.backblazeb2.com/file/<bucket>/<key>`
Mit Cloudflare-CDN (optional, gratis Traffic): `https://fotos.fkgstudents.dpdns.org/<key>`

Helfer-Beispiel (wird nach der Einrichtung mit den echten Werten konfiguriert):
```js
// assets/storage.js (Beispiel – Werte nach Setup einsetzen)
(function (global) {
  var B2_BASE = "https://f004.backblazeb2.com/file/fkg-fotos"; // Friendly URL + Bucket
  var B2_CDN  = ""; // optional: "https://fotos.fkgstudents.dpdns.org"
  function fotoUrl(key) {
    var base = B2_CDN || B2_BASE;
    return base.replace(/\/$/, "") + "/" + String(key).replace(/^\//, "");
  }
  global.FKGStorage = { fotoUrl: fotoUrl };
})(window);
```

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
Der Browser lädt die Datei dann direkt per PUT zu B2 hoch; angezeigt wird sie über die public/CDN-URL.

## Sicherheit
- Schlüssel nur in GitHub-Secrets bzw. Supabase-Secrets, nie im Repo/Browser/Chat.
- B2-Application-Key nur auf den Foto-Bucket beschränkt.
- MEGA-Archiv-Konto mit starkem Passwort (2FA optional; dann TOTP-Automatik nötig).

## Status / nächste Schritte
1. Nutzer legt B2- + MEGA-Konto an, setzt Secrets, merged den PR.
2. Agent testet die Brücken (`ls`/`df`).
3. Agent baut die Presign-Upload-Funktion + bindet die Website schrittweise an.
