#!/usr/bin/env bash
# ============================================================================
# End-to-End-Test der ÖFFENTLICHEN Foto-Anzeige über die deployed Function b2-view.
# Voraussetzung: In der DB existiert ein freigegebener Eintrag mit image_path = $1
# (wird vom Agenten über den Supabase-Connector angelegt und danach gelöscht).
# Ablauf: Testfoto mit bekanntem Namen nach B2 laden -> b2-view (anon) muss 302
# liefern -> der Redirect muss das echte JPEG liefern -> Testfoto wieder löschen.
# Läuft in GitHub Actions (freies Internet), nutzt rclone + die GitHub-B2-Secrets.
# ============================================================================
set -euo pipefail

KEY="${1:?Bitte Foto-Schlüssel (UUID.jpg) als Argument übergeben}"
FN="https://rsshyrnohmiotwohspvw.supabase.co/functions/v1"
ANON="sb_publishable_olgYybAcmvNySIl_-xyknw_41MZ_XXR"
PASS=0; FAIL=0
ok()  { echo "PASS: $1"; PASS=$((PASS+1)); }
bad() { echo "FAIL: $1"; FAIL=$((FAIL+1)); }

TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

base64 -d > "$TMP/test.jpg" <<'B64'
/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0a
HBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAA
AAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==
B64

# --- 1) Testfoto mit bekanntem Namen nach B2 laden --------------------------
if rclone copyto "$TMP/test.jpg" "b2:${B2_BUCKET}/${KEY}" 2>/dev/null; then
  ok "Testfoto in B2 abgelegt ($KEY)"
else
  bad "Testfoto konnte nicht nach B2 geladen werden"; echo "Ergebnis: $PASS PASS, $FAIL FAIL"; exit 1
fi

# --- 2) b2-view (anon) muss 302 auf signierte B2-URL liefern ----------------
STATUS=$(curl -s -o "$TMP/body" -D "$TMP/hdr" -w "%{http_code}" "$FN/b2-view?key=$KEY" -H "apikey: $ANON")
LOC=$(grep -i '^location:' "$TMP/hdr" | sed 's/^[Ll]ocation:[[:space:]]*//' | tr -d '\r')
if [ "$STATUS" = "302" ] && [ -n "$LOC" ]; then
  ok "b2-view: freigegebenes Foto -> 302 auf signierte URL"
else
  bad "b2-view: Status=$LOC erwartet 302 (Status=$STATUS, Antwort=$(cat "$TMP/body"))"
fi

# --- 3) Der Redirect muss das echte JPEG liefern ----------------------------
if [ -n "$LOC" ]; then
  DSTATUS=$(curl -s -o "$TMP/got.jpg" -w "%{http_code}" "$LOC")
  MAGIC=$(head -c 3 "$TMP/got.jpg" | od -An -tx1 | tr -d ' \n')
  if [ "$DSTATUS" = "200" ] && [ "$MAGIC" = "ffd8ff" ]; then
    ok " Öffentliche Foto-URL liefert echtes JPEG (Status=$DSTATUS)"
  else
    bad "Foto-Download: Status=$DSTATUS magic=$MAGIC (erwartet 200 + ffd8ff)"
  fi
fi

# --- 4) Testfoto wieder aus B2 entfernen ------------------------------------
if rclone deletefile "b2:${B2_BUCKET}/${KEY}" 2>/dev/null; then
  ok "Testfoto wieder entfernt ($KEY)"
else
  bad "Testfoto konnte nicht entfernt werden — Cleanup holt es in 24 h nach"
fi

echo "----------------------------------------"
echo "Ergebnis: $PASS PASS, $FAIL FAIL"
[ "$FAIL" -eq 0 ]
