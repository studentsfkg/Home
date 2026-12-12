#!/usr/bin/env bash
# ============================================================================
# Live-Test der deployed Supabase Edge Functions (spicker-upload/view/delete/cleanup)
# gegen den ECHTEN B2-Speicher. Läuft in GitHub Actions (freies Internet).
# Prüft, ob die Supabase-Secrets B2_KEY_ID/B2_APP_KEY wirklich funktionieren und
# die Spicker-Fotos mit Präfix "spicker/" landen. Am Ende wird das Testfoto wieder
# aus B2 entfernt (rclone, GitHub-Secrets).
# ============================================================================
set -euo pipefail

FN="https://rsshyrnohmiotwohspvw.supabase.co/functions/v1"
# Publishable Key ist öffentlich (steht auch im Website-Code) — kein Geheimnis.
ANON="sb_publishable_olgYybAcmvNySIl_-xyknw_41MZ_XXR"
PASS=0; FAIL=0
ok()  { echo "PASS: $1"; PASS=$((PASS+1)); }
bad() { echo "FAIL: $1"; FAIL=$((FAIL+1)); }

TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

# Ein echtes 1x1-JPEG (gültige Datei-Header), damit der Upload nicht am Typ scheitert.
base64 -d > "$TMP/test.jpg" <<'B64'
/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0a
HBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAA
AAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==
B64

# --- 1) Upload: echtes Foto hochladen (mit spicker/-Präfix) ------------------
STATUS=$(curl -s -o "$TMP/up.json" -w "%{http_code}" -X POST "$FN/spicker-upload" \
  -H "apikey: $ANON" -F "file=@$TMP/test.jpg;type=image/jpeg")
KEY=$(jq -r '.key // empty' "$TMP/up.json" 2>/dev/null || true)
if [ "$STATUS" = "200" ] && echo "$KEY" | grep -Eq '^spicker/[0-9a-f-]{36}\.jpg$'; then
  ok "spicker-upload: Foto hochgeladen (key=$KEY)"
else
  bad "spicker-upload: Status=$STATUS Antwort=$(cat "$TMP/up.json")"
fi

# --- 2) Upload: falsche Datei (Text als JPEG) wird abgelehnt ----------------
printf 'kein bild' > "$TMP/fake.jpg"
STATUS=$(curl -s -o "$TMP/fake.json" -w "%{http_code}" -X POST "$FN/spicker-upload" \
  -H "apikey: $ANON" -F "file=@$TMP/fake.jpg;type=image/jpeg")
if [ "$STATUS" = "415" ]; then ok "spicker-upload: Fake-Bild abgelehnt (415)"; else bad "spicker-upload: Fake nicht abgelehnt (Status=$STATUS)"; fi

# --- 3) View: ungültiger Schlüssel -> 400 -----------------------------------
STATUS=$(curl -s -o "$TMP/v1.json" -w "%{http_code}" "$FN/spicker-view?key=invalid" -H "apikey: $ANON")
if [ "$STATUS" = "400" ]; then ok "spicker-view: ungültiger Schlüssel (400)"; else bad "spicker-view: ungültiger Schlüssel (Status=$STATUS)"; fi

# --- 4) View: Schlüssel ohne spicker/-Präfix -> 400 -------------------------
STATUS=$(curl -s -o "$TMP/v2.json" -w "%{http_code}" \
  "$FN/spicker-view?key=00000000-0000-4000-8000-000000000000.jpg" -H "apikey: $ANON")
if [ "$STATUS" = "400" ]; then ok "spicker-view: Key ohne Präfix abgelehnt (400)"; else bad "spicker-view: Key ohne Präfix (Status=$STATUS)"; fi

# --- 5) View: unbekanntes (nicht freigegebenes) Foto -> 404 für anon --------
STATUS=$(curl -s -o "$TMP/v3.json" -w "%{http_code}" \
  "$FN/spicker-view?key=spicker/00000000-0000-4000-8000-000000000000.jpg" -H "apikey: $ANON")
if [ "$STATUS" = "404" ]; then ok "spicker-view: nicht freigegebenes Foto verborgen (404)"; else bad "spicker-view: Freigabe-Schutz (Status=$STATUS)"; fi

# --- 6) Delete: ohne Admin-Login -> 401 -------------------------------------
STATUS=$(curl -s -o "$TMP/d.json" -w "%{http_code}" -X POST "$FN/spicker-delete" \
  -H "apikey: $ANON" -H "Content-Type: application/json" \
  -d '{"key":"spicker/00000000-0000-4000-8000-000000000000.jpg"}')
if [ "$STATUS" = "401" ]; then ok "spicker-delete: ohne Login abgelehnt (401)"; else bad "spicker-delete: ohne Login (Status=$STATUS)"; fi

# --- 7) Cleanup: ohne Secret -> 401 -----------------------------------------
STATUS=$(curl -s -o "$TMP/c.json" -w "%{http_code}" -X POST "$FN/spicker-cleanup" -H "apikey: $ANON")
if [ "$STATUS" = "401" ]; then ok "spicker-cleanup: ohne Secret abgelehnt (401)"; else bad "spicker-cleanup: ohne Secret (Status=$STATUS)"; fi

# --- 8) Testfoto wieder aus B2 entfernen (rclone, GitHub-Secrets) -----------
if [ -n "$KEY" ]; then
  if rclone deletefile "b2:${B2_BUCKET}/${KEY}" 2>/dev/null; then
    ok "Testfoto wieder entfernt ($KEY)"
  else
    bad "Testfoto konnte nicht entfernt werden ($KEY) — Cleanup holt es in 24 h nach"
  fi
fi

echo "----------------------------------------"
echo "Ergebnis: $PASS PASS, $FAIL FAIL"
[ "$FAIL" -eq 0 ]
