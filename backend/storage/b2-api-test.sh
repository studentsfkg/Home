#!/usr/bin/env bash
# ============================================================================
# Testet den direkten B2-API-Weg, den die Supabase Edge Functions benutzen:
#   authorize -> list_buckets -> download_authorization -> upload -> download
#   -> list_file_versions -> delete_file_version
# Läuft in GitHub Actions mit den Secrets B2_KEY_ID, B2_APP_KEY, B2_BUCKET.
# Erwartete Bucket-ID kann als 1. Argument übergeben werden (optional).
# ============================================================================
set -euo pipefail

EXPECTED_ID="${1:-}"
API="https://api.backblazeb2.com/b2api/v3"
PASS=0; FAIL=0
ok()   { echo "PASS: $1"; PASS=$((PASS+1)); }
bad()  { echo "FAIL: $1"; FAIL=$((FAIL+1)); }

# --- 1) Authorize -----------------------------------------------------------
AUTH_JSON=$(curl -fsS -u "${B2_KEY_ID}:${B2_APP_KEY}" "$API/b2_authorize_account") || { bad "authorize"; exit 1; }
# Backblaze hat zwei Antwortformate: alt (apiUrl oben) und neu (apiInfo.storageApi.apiUrl).
# Wir unterstützen beide. (Nur Feldnamen ausgeben, keine Werte = keine Geheimnisse.)
echo "Authorize-Felder: $(echo "$AUTH_JSON" | jq -c 'keys')"
TOKEN=$(echo "$AUTH_JSON" | jq -r '.authorizationToken')
API_URL=$(echo "$AUTH_JSON" | jq -r '.apiUrl // .apiInfo.storageApi.apiUrl')
DL_URL=$(echo "$AUTH_JSON" | jq -r '.downloadUrl // .apiInfo.storageApi.downloadUrl')
ACCOUNT_ID=$(echo "$AUTH_JSON" | jq -r '.accountId')
if [ -z "$API_URL" ] || [ "$API_URL" = "null" ]; then bad "authorize: apiUrl fehlt in beiden Formaten"; exit 1; fi
ok "authorize (apiUrl=$API_URL)"

# --- 2) Bucket finden + ID prüfen -------------------------------------------
BUCKETS=$(curl -fsS -H "Authorization: $TOKEN" -H "Content-Type: application/json" \
  -d "{\"accountId\":\"$ACCOUNT_ID\",\"bucketName\":\"$B2_BUCKET\"}" "$API_URL/b2api/v3/b2_list_buckets")
BUCKET_ID=$(echo "$BUCKETS" | jq -r '.buckets[0].bucketId // empty')
BUCKET_NAME=$(echo "$BUCKETS" | jq -r '.buckets[0].bucketName // empty')
if [ -z "$BUCKET_ID" ]; then bad "Bucket '$B2_BUCKET' nicht gefunden"; exit 1; fi
ok "list_buckets (Name=$BUCKET_NAME)"
if [ -n "$EXPECTED_ID" ]; then
  if [ "$BUCKET_ID" = "$EXPECTED_ID" ]; then ok "Bucket-ID stimmt mit Nutzerangabe überein"; else bad "Bucket-ID weicht ab: $BUCKET_ID != $EXPECTED_ID"; fi
fi

# --- 3) Download-Authorization (braucht shareFiles-Recht) -------------------
DLAUTH=$(curl -fsS -H "Authorization: $TOKEN" -H "Content-Type: application/json" \
  -d "{\"bucketId\":\"$BUCKET_ID\",\"fileNamePrefix\":\"_api-test/\",\"validDurationInSeconds\":3600}" \
  "$API_URL/b2api/v3/b2_get_download_authorization") || { bad "get_download_authorization (shareFiles fehlt?)"; exit 1; }
DL_TOKEN=$(echo "$DLAUTH" | jq -r '.authorizationToken')
ok "get_download_authorization"

# --- 4) Upload-URL holen + Testdatei hochladen ------------------------------
UP=$(curl -fsS -H "Authorization: $TOKEN" -H "Content-Type: application/json" \
  -d "{\"bucketId\":\"$BUCKET_ID\"}" "$API_URL/b2api/v3/b2_get_upload_url")
UP_URL=$(echo "$UP" | jq -r '.uploadUrl')
UP_TOKEN=$(echo "$UP" | jq -r '.authorizationToken')
CONTENT="fkg-api-test $(date -u +%FT%TZ)"
SHA1=$(printf '%s' "$CONTENT" | sha1sum | cut -d' ' -f1)
FILE="_api-test/test.txt"
UPRES=$(curl -fsS -X POST "$UP_URL" \
  -H "Authorization: $UP_TOKEN" \
  -H "X-Bz-File-Name: $FILE" \
  -H "Content-Type: text/plain" \
  -H "X-Bz-Content-Sha1: $SHA1" \
  --data-binary "$CONTENT")
FILE_ID=$(echo "$UPRES" | jq -r '.fileId')
ok "upload (fileId vorhanden: $([ -n "$FILE_ID" ] && echo ja || echo nein))"

# --- 5) Download über signierte URL (wie b2-view sie baut) ------------------
GOT=$(curl -fsS "$DL_URL/file/$BUCKET_NAME/$FILE?Authorization=$DL_TOKEN")
if [ "$GOT" = "$CONTENT" ]; then ok "download ueber Download-Authorization-URL"; else bad "download: Inhalt weicht ab"; fi

# --- 6) Versionen listen + löschen (wie b2-delete / Cleanup) ----------------
VERS=$(curl -fsS -H "Authorization: $TOKEN" -H "Content-Type: application/json" \
  -d "{\"bucketId\":\"$BUCKET_ID\",\"prefix\":\"$FILE\",\"maxFileCount\":100}" \
  "$API_URL/b2api/v3/b2_list_file_versions")
N=$(echo "$VERS" | jq '.files | length')
ok "list_file_versions ($N Versionen)"
echo "$VERS" | jq -c '.files[]' | while read -r f; do
  FID=$(echo "$f" | jq -r '.fileId'); FNAME=$(echo "$f" | jq -r '.fileName')
  curl -fsS -H "Authorization: $TOKEN" -H "Content-Type: application/json" \
    -d "{\"fileId\":\"$FID\",\"fileName\":\"$FNAME\"}" "$API_URL/b2api/v3/b2_delete_file_version" >/dev/null
done
ok "delete_file_version (Testdatei entfernt)"

echo "----------------------------------------"
echo "Ergebnis: $PASS PASS, $FAIL FAIL"
[ "$FAIL" -eq 0 ]
