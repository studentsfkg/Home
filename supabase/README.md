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
│   ├── 20261127143524_...            # Cronjob Schülerzeitung-Cleanup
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
| `schoolnews-cleanup` | Löscht abgelaufene Schülerzeitungs-Beiträge | Header `x-cleanup-secret` |

> **Hinweis:** `schoolnews-cleanup` wurde direkt im Dashboard erstellt;
> der Quelltext liegt (noch) nicht in diesem Ordner. Bei Gelegenheit aus
> dem Dashboard exportieren und hier unter `functions/schoolnews-cleanup/`
> ablegen, damit der Bauplan vollständig ist.

## Secrets (Werte stehen NICHT im Repo!)

Beim Neuaufsetzen selbst Zufallswerte vergeben (z. B. `openssl rand -hex 32`)
und an **beiden** Stellen identisch hinterlegen:

| Edge-Function-Secret | Vault-Secret | Verwendung |
|---|---|---|
| `SCHULNEWS_CLEANUP_SECRET` | `schulnews_cleanup_secret` | Schülerzeitung-Cleanup |
| `FUNDGRUBE_CLEANUP_SECRET` | `fundgrube_cleanup_secret` | Fundgrube-Cleanup |

Zusätzlich im Vault: `schulnews_project_url` (die Projekt-URL, wird von
beiden Cronjobs benutzt). `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` usw.
stellt Supabase den Funktionen automatisch bereit.

Die Alt-Secrets `PROJECT_URL` und `SERVICE_ROLE_KEY` sind Duplikate der
automatischen Werte und können entfernt werden, sobald keine alte
Funktionsversion sie mehr nutzt.

## Cronjobs

| Job | Zeitplan | Aufgabe |
|---|---|---|
| `schulnews-cleanup-every-15-minutes` | alle 15 Minuten | abgelaufene News löschen |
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
