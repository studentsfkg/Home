# Supabase – FKG Students

Projekt: `streitschlichter-fkg's Project` · Ref: `rsshyrnohmiotwohspvw` · Region: `eu-central-1` (Frankfurt)

Dieser Ordner ist der **Bauplan der Datenbank**: Schema, Regeln, Funktionen
und Zeitpläne als Dateien – damit alles nachvollziehbar und reproduzierbar ist.

## Struktur

```
supabase/
├── migrations/                  # SQL-Dateien in zeitlicher Reihenfolge
│   ├── 20261117000000_baseline.sql   # Kern-Schema (nachträglich dokumentiert)
│   ├── 20261127143508_...            # pg_cron + pg_net aktivieren
│   ├── 20261127143524_...            # Cronjob Spicker-Cleanup
│   ├── 20261127192208_...            # Nur Redakteure dürfen veröffentlichen
│   ├── 20261201120911_...            # News: Ablauf sofort sichtbar + Limits
│   ├── 20261201120917_...            # Fundgrube: Limits, Index, Upload-Regel
│   └── 20261201121014_...            # Cronjob Fundgrube-Cleanup
└── functions/
    ├── fundgrube-public-images/ # Signierte Foto-URLs (Batch), nur approved
    └── fundgrube-cleanup/       # Löscht abgelehnte Meldungen + verwaiste Fotos
```

## Wichtig: So arbeitet man damit

- **Bestehendes Projekt:** Die Dateien hier sind bereits angewendet.
  Die `baseline.sql` NICHT erneut ausführen. Neue Änderungen immer als
  neue Datei `YYYYMMDDHHMMSS_name.sql` ergänzen UND im Supabase-Dashboard
  (SQL Editor) bzw. per Supabase-CLI (`supabase db push`) anwenden.
- **Frisches Projekt:** Secrets anlegen (siehe unten), dann `baseline.sql`
  und alle Migrations in Reihenfolge ausführen, danach die Edge Functions
  deployen (`supabase functions deploy ...`).

## Edge Functions

| Funktion | Zweck | Schutz |
|---|---|---|
| `fundgrube-public-images` | Signierte URLs für Fotos freigegebener Fundmeldungen; Batch (`item_ids`) und Einzelaufruf (`item_id`) | öffentlich, signiert aber nur `approved` + max. 90 Tage alte Meldungen |
| `fundgrube-cleanup` | Löscht abgelehnte Meldungen (>14 Tage) samt Foto und verwaiste Fotos (>24 h) | Header `x-cleanup-secret` |
| `spicker-upload` | Nimmt ein Spicker-Foto entgegen und legt es mit Präfix `spicker/` in B2 ab | öffentlich (Typ/Größe geprüft), Dateiname serverseitig |
| `spicker-view` | Signierte B2-URL für Spicker-Fotos; GET öffentlich nur `approved` + nicht abgelaufen, POST Vorschau für Redakteure/Admin | öffentlich (freigegeben) bzw. Redakteur-JWT |
| `spicker-delete` | Löscht ein Spicker-Foto (alle Versionen) | MainAdmin (`SPICKER_ADMIN_ID`); Redakteur nur eigene verwaiste Fotos |
| `spicker-cleanup` | Löscht abgelaufene Beiträge samt B2-Foto und verwaiste `spicker/`-Fotos (>24 h) | Header `x-cleanup-secret` |
| `schoolnews-cleanup` | Alt: löschte abgelaufene Spicker-Beiträge (Supabase-Storage) — durch `spicker-cleanup` ersetzt | Header `x-cleanup-secret` |

> **Hinweis:** Die Spicker-Fotos liegen jetzt in B2 (Präfix `spicker/`), nicht mehr
> in Supabase-Storage. Der Cronjob ruft `spicker-cleanup` auf. Die alte Funktion
> `schoolnews-cleanup` (direkt im Dashboard erstellt, Quelltext nicht im Repo) wird
> nicht mehr aufgerufen und kann entfernt werden. Das Präfix `spicker/` trennt die
> Spicker-Fotos von den Fundsachen-Fotos im selben Bucket — die Fundgrube-Aufräumung
> (nur nackte UUIDs) fasst sie nie an.

## Secrets (Werte stehen NICHT im Repo!)

Beim Neuaufsetzen selbst Zufallswerte vergeben (z. B. `openssl rand -hex 32`)
und an **beiden** Stellen identisch hinterlegen:

| Edge-Function-Secret | Vault-Secret | Verwendung |
|---|---|---|
| `SCHULNEWS_CLEANUP_SECRET` | `schulnews_cleanup_secret` | Spicker-Cleanup |
| `FUNDGRUBE_CLEANUP_SECRET` | `fundgrube_cleanup_secret` | Fundgrube-Cleanup |

Zusätzlich im Vault: `schulnews_project_url` (die Projekt-URL, wird von
beiden Cronjobs benutzt). `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` usw.
stellt Supabase den Funktionen automatisch bereit.

Weitere Edge-Function-Secrets (kein Vault nötig): `B2_KEY_ID`, `B2_APP_KEY`,
`B2_BUCKET` (Foto-Speicher, von Fundgrube und Spicker gemeinsam genutzt),
`FUNDGRUBE_ADMIN_ID` und `SPICKER_ADMIN_ID` (jeweils die MainAdmin-UUID).

Die Alt-Secrets `PROJECT_URL` und `SERVICE_ROLE_KEY` sind Duplikate der
automatischen Werte und können entfernt werden, sobald keine alte
Funktionsversion sie mehr nutzt.

## Cronjobs

| Job | Zeitplan | Aufgabe |
|---|---|---|
| `schulnews-cleanup-every-15-minutes` | alle 15 Minuten | abgelaufene News + B2-Fotos löschen (`spicker-cleanup`) |
| `fundgrube-cleanup-hourly` | stündlich um :23 | abgelehnte Meldungen + verwaiste Fotos löschen |

Kontrolle im Dashboard unter **Integrations → Cron** bzw. per SQL:
`select * from cron.job_run_details order by start_time desc limit 20;`

## Rollen und Zugang

- Signup ist **deaktiviert**; Konten werden im Dashboard angelegt.
- Kontakt-Admins: Tabelle `message_admins` (UUID eintragen).
- Zeitungs-Redakteure: Tabelle `schulnews_editors` (UUID eintragen).
- Fundgruben-Admin: aktuell **fest per UUID** in Policies + Frontend
  (`Schulleben/Fundsachen/index.html`). Empfehlung: eigene Admin-Tabelle
  nach Muster von `message_admins` anlegen und Policies umstellen.

## Aufräum-Kandidaten (noch nicht gelöscht)

- Tabelle `schoolnews_articles` (leer, ungenutzt, Tippfehler-Zwilling)
- Storage-Bucket `schulnews` (leer, ohne Policies/Limits)
