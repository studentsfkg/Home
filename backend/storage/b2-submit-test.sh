#!/usr/bin/env bash
# ============================================================================
# Testet den ECHTEN Einreich-Weg der Website: POST an die Supabase-REST-API mit
# demselben Publishable-Key wie der Browser (Rolle anon). Legt eine pending-Meldung
# an (ohne RETURNING, genau wie das Formular) und meldet Status + Antwort.
# Der Agent räumt den Test-Eintrag danach über den Connector wieder weg.
# ============================================================================
set -euo pipefail

URL="https://rsshyrnohmiotwohspvw.supabase.co/rest/v1/fundgrube_items"
ANON="sb_publishable_olgYybAcmvNySIl_-xyknw_41MZ_XXR"
KEY="$(cat /proc/sys/kernel/random/uuid).jpg"

BODY=$(jq -n --arg k "$KEY" '{
  title: "Submit-Test",
  description: "Automatischer Test des Einreich-Wegs",
  location: "Test",
  found_at: "2026-12-01",
  image_path: $k,
  status: "pending"
}')

STATUS=$(curl -s -o /tmp/resp.json -w "%{http_code}" -X POST "$URL" \
  -H "apikey: $ANON" -H "Authorization: Bearer $ANON" \
  -H "Content-Type: application/json" -H "Prefer: return=minimal" \
  -d "$BODY")

echo "HTTP-Status: $STATUS"
echo "Antwort: $(cat /tmp/resp.json)"
echo "TEST-KEY: $KEY"

if [ "$STATUS" = "201" ]; then
  echo "PASS: Einreichen als Besucher funktioniert (201 Created)"
else
  echo "FAIL: Einreichen fehlgeschlagen (Status=$STATUS)"
  exit 1
fi
