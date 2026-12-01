# PocketBase-Backend (Oracle Cloud Always Free)

Dieses Verzeichnis enthält die komplette Automatisierung, um ein **PocketBase**-Backend
(„Mini-Supabase": Datenbank + Login + Datei-Speicher + Echtzeit + Admin-UI) auf einem
**kostenlosen Oracle-Cloud-Server** zu betreiben – mit **200 GB Speicher, dauerhaft gratis**.

Die Einrichtung und Verwaltung läuft über eine **GitHub-Actions-Brücke**
(`.github/workflows/pocketbase.yml`), damit der Agent vollen Zugriff hat, ohne dass
Schlüssel im Chat landen.

## Dateien
| Datei | Zweck |
|---|---|
| `docker-compose.yml` | PocketBase + Caddy (automatisches HTTPS) |
| `Caddyfile` | Reverse-Proxy: Domain → PocketBase, holt Let's-Encrypt-Zertifikat |
| `remote.sh` | Läuft auf dem Server: installiert Docker, öffnet Firewall, startet/verwaltet den Stack |
| `.env.example` | Zeigt die erwarteten Werte (echte `.env` kommt aus GitHub-Secrets) |

## Architektur
```
Browser (Website, HTTPS)
        │
        ▼
Caddy :443  ── reverse_proxy ──►  PocketBase :8090  ──►  /pb_data (SQLite + Dateien)
(autom. HTTPS)                    (Admin-UI /_/, API /api/)        auf /opt/pocketbase/pb_data
```
- Öffentlich erreichbar: nur **80/443** (Caddy). PocketBase selbst ist nur lokal gebunden.
- Daten liegen persistent in `/opt/pocketbase/pb_data` (Datenbank + alle hochgeladenen Dateien).
- Der Admin-Account wird vom Image automatisch aus `PB_ADMIN_EMAIL` / `PB_ADMIN_PASSWORD` angelegt.

## Benötigte GitHub-Secrets
`PB_SSH_HOST`, `PB_SSH_USER` (= `ubuntu`), `PB_SSH_KEY`, `PB_DOMAIN`, `PB_ADMIN_EMAIL`, `PB_ADMIN_PASSWORD`.

## Bedienung (durch den Agenten via `gh workflow run`)
```bash
# Einmalig einrichten:
gh workflow run pocketbase.yml -f action=setup
# Zustand prüfen:
gh workflow run pocketbase.yml -f action=status
# Backup:
gh workflow run pocketbase.yml -f action=backup
# PocketBase-CLI (z. B. Superuser):
gh workflow run pocketbase.yml -f action=pb -f command='superuser upsert mail@x.de Passwort'
# Beliebiger Server-Befehl (voller Zugriff):
gh workflow run pocketbase.yml -f action=shell -f command='df -h'
# Logs / Neustart / Update:
gh workflow run pocketbase.yml -f action=logs
gh workflow run pocketbase.yml -f action=restart
gh workflow run pocketbase.yml -f action=update
# Ergebnis lesen:
gh run list --workflow=pocketbase.yml --limit 1
gh run view <RUN_ID> --log
```

## Sicherheit
- Schlüssel nur in GitHub-Secrets, nie im Repository oder Chat.
- `.env` auf dem Server mit `chmod 600`.
- SSH nur mit Schlüssel (Oracle-Standard), Passwort-Login aus.
- `shell`/`pb` sind mächtig (Root auf dem Server) – nur der Repo-Inhaber kann den Workflow starten.

## Frontend-Anbindung (späterer Schritt)
Die Website spricht PocketBase über das JS-SDK an:
```html
<script src="https://cdn.jsdelivr.net/npm/pocketbase@0.26/dist/pocketbase.umd.js"></script>
<script>
  const pb = new PocketBase("https://api.fkgstudents.dpdns.org");
  // Beispiel: pb.collection("fundsachen").getList(1, 50)
</script>
```
Die Umstellung der bestehenden Supabase-Aufrufe erfolgt schrittweise, sobald das Backend live ist.
