// Räumt die Spicker regelmäßig auf (Aufruf per Cron) — B2-Version.
// 1) Abgelaufene Beiträge (expires_at < jetzt) werden samt Foto gelöscht.
// 2) Verwaiste Spicker-Fotos (älter als 24 h, gehören zu keinem Beitrag) werden gelöscht.
// Nur Dateien mit Präfix "spicker/" werden angefasst – Fundsachen-Fotos bleiben unberührt.
// Geschützt über den Header "x-cleanup-secret" (Secret: SCHULNEWS_CLEANUP_SECRET).
// Secrets: B2_KEY_ID, B2_APP_KEY, B2_BUCKET, SCHULNEWS_CLEANUP_SECRET.
import { createClient } from "npm:@supabase/supabase-js@2";

const ORPHAN_MIN_AGE_HOURS = 24;
const PAGE_SIZE = 1000;
const MAX_PAGES = 20;
const FILE_PATTERN =
  /^spicker\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/;
const B2_AUTH_URL = Deno.env.get("B2_AUTH_URL") ??
  "https://api.backblazeb2.com/b2api/v3/b2_authorize_account";

type B2Auth = { apiUrl: string; token: string; bucketId: string; expires: number };
let authCache: B2Auth | null = null;

function json(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function secretsMatch(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function getB2Auth(): Promise<B2Auth> {
  if (authCache && authCache.expires > Date.now()) return authCache;

  const keyId = Deno.env.get("B2_KEY_ID");
  const appKey = Deno.env.get("B2_APP_KEY");
  const bucketName = Deno.env.get("B2_BUCKET");
  if (!keyId || !appKey || !bucketName) {
    throw new Error("B2-Schlüssel fehlen in Supabase (B2_KEY_ID/B2_APP_KEY/B2_BUCKET).");
  }

  const res = await fetch(B2_AUTH_URL, {
    headers: { Authorization: "Basic " + btoa(keyId + ":" + appKey) },
  });
  if (!res.ok) throw new Error("B2-Anmeldung fehlgeschlagen (" + res.status + ").");
  const j = await res.json();
  const storage = j.apiInfo?.storageApi ?? j;
  const apiUrl: string = storage.apiUrl;
  const token: string = j.authorizationToken;
  const accountId: string = j.accountId;
  if (!apiUrl || !token) throw new Error("Unerwartete B2-Antwort (apiUrl fehlt).");

  const lb = await fetch(apiUrl + "/b2api/v3/b2_list_buckets", {
    method: "POST",
    headers: { Authorization: token, "Content-Type": "application/json" },
    body: JSON.stringify({ accountId, bucketName }),
  });
  if (!lb.ok) throw new Error("B2-Bucket-Suche fehlgeschlagen (" + lb.status + ").");
  const bucket = ((await lb.json()).buckets ?? []).find(
    (b: { bucketName: string }) => b.bucketName === bucketName,
  );
  if (!bucket) throw new Error("B2-Bucket nicht gefunden: " + bucketName);

  authCache = {
    apiUrl,
    token,
    bucketId: bucket.bucketId,
    expires: Date.now() + 30 * 60 * 1000,
  };
  return authCache;
}

async function b2Post(
  auth: B2Auth,
  method: string,
  body: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const res = await fetch(auth.apiUrl + "/b2api/v3/" + method, {
    method: "POST",
    headers: { Authorization: auth.token, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(method + " fehlgeschlagen (" + res.status + ").");
  return await res.json();
}

// Löscht alle Versionen einer Datei; gibt die Anzahl gelöschter Versionen zurück.
async function deleteAllVersions(auth: B2Auth, key: string): Promise<number> {
  let deleted = 0;
  let startFileName: string | undefined;
  let startFileId: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const body: Record<string, unknown> = {
      bucketId: auth.bucketId,
      prefix: key,
      maxFileCount: 1000,
    };
    if (startFileName) body.startFileName = startFileName;
    if (startFileId) body.startFileId = startFileId;
    const res = await b2Post(auth, "b2_list_file_versions", body);
    const files = (res.files ?? []) as Array<{ fileId: string; fileName: string }>;
    for (const f of files) {
      if (f.fileName !== key) continue;
      await b2Post(auth, "b2_delete_file_version", {
        fileId: f.fileId,
        fileName: f.fileName,
      });
      deleted++;
    }
    startFileName = (res.nextFileName as string | null) ?? undefined;
    startFileId = (res.nextFileId as string | null) ?? undefined;
    if (!startFileName) break;
  }
  return deleted;
}

async function handle(req: Request): Promise<Response> {
  if (req.method !== "POST") {
    return json({ success: false, error: "Nur POST erlaubt." }, 405);
  }

  const expected = Deno.env.get("SCHULNEWS_CLEANUP_SECRET");
  const provided = req.headers.get("x-cleanup-secret") ?? "";
  if (!expected || !secretsMatch(provided, expected)) {
    return json({ success: false, error: "Nicht autorisiert." }, 401);
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !serviceKey) {
      throw new Error("Server-Konfiguration fehlt.");
    }

    const supabase = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false },
    });
    const auth = await getB2Auth();

    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    const failed: string[] = [];
    let deletedExpired = 0;
    let deletedOrphans = 0;

    // 1) Abgelaufene Beiträge samt Foto löschen.
    const { data: expired, error: expiredError } = await supabase
      .from("schulnews_articles")
      .select("id, image_path")
      .lt("expires_at", nowIso);

    if (expiredError) throw expiredError;

    for (const item of expired ?? []) {
      try {
        if (item.image_path) {
          await deleteAllVersions(auth, item.image_path);
        }

        // Nur löschen, wenn immer noch abgelaufen (Schutz gegen zwischenzeitliche Freigabe).
        const { data: deleted, error: deleteError } = await supabase
          .from("schulnews_articles")
          .delete()
          .eq("id", item.id)
          .lt("expires_at", nowIso)
          .select("id");
        if (deleteError) throw deleteError;

        if (deleted && deleted.length > 0) deletedExpired++;
      } catch (error) {
        console.error(`Cleanup: Beitrag ${item.id} fehlgeschlagen:`, error);
        failed.push(String(item.id));
      }
    }

    // 2) Verwaiste Fotos finden: erst alle referenzierten Pfade sammeln,
    //    dann den B2-Bucket auflisten und vergleichen (nur spicker/-Dateien).
    const referenced = new Set<string>();
    for (let page = 0; page < MAX_PAGES; page++) {
      const { data: rows, error } = await supabase
        .from("schulnews_articles")
        .select("image_path")
        .not("image_path", "is", null)
        .range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);
      if (error) throw error;
      for (const row of rows ?? []) {
        if (row.image_path) referenced.add(row.image_path);
      }
      if (!rows || rows.length < PAGE_SIZE) break;
    }

    const orphanCutoff = now - ORPHAN_MIN_AGE_HOURS * 60 * 60 * 1000;
    // Pro Dateiname das jüngste Upload-Datum merken (B2 liefert Millisekunden).
    const newestUpload = new Map<string, number>();
    let startFileName: string | undefined;
    let startFileId: string | undefined;

    for (let page = 0; page < MAX_PAGES; page++) {
      const body: Record<string, unknown> = {
        bucketId: auth.bucketId,
        prefix: "spicker/",
        maxFileCount: PAGE_SIZE,
      };
      if (startFileName) body.startFileName = startFileName;
      if (startFileId) body.startFileId = startFileId;
      const res = await b2Post(auth, "b2_list_file_versions", body);
      const files = (res.files ?? []) as Array<{
        fileName: string;
        uploadTimestamp: number;
        action: string;
      }>;

      for (const f of files) {
        if (f.action !== "upload") continue;
        if (!FILE_PATTERN.test(f.fileName)) continue;
        const prev = newestUpload.get(f.fileName) ?? 0;
        if (f.uploadTimestamp > prev) {
          newestUpload.set(f.fileName, f.uploadTimestamp);
        }
      }

      startFileName = (res.nextFileName as string | null) ?? undefined;
      startFileId = (res.nextFileId as string | null) ?? undefined;
      if (!startFileName) break;
    }

    for (const [name, uploaded] of newestUpload) {
      if (referenced.has(name)) continue;
      if (uploaded > orphanCutoff) continue;
      try {
        await deleteAllVersions(auth, name);
        deletedOrphans++;
      } catch (error) {
        console.error("Cleanup: Verwaistes Foto fehlgeschlagen:", name, error);
        failed.push(name);
      }
    }

    const success = failed.length === 0;
    return json(
      {
        success,
        deletedExpired,
        deletedOrphans,
        failed,
        timestamp: new Date(now).toISOString(),
      },
      success ? 200 : 207,
    );
  } catch (error) {
    console.error("spicker-cleanup:", error);
    return json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Unbekannter Fehler",
      },
      500,
    );
  }
}

// PORT wird nur für lokale Tests gesetzt; auf Supabase läuft der Standard-Weg.
const testPort = Deno.env.get("PORT");
if (testPort) {
  Deno.serve({ port: Number(testPort) }, handle);
} else {
  Deno.serve(handle);
}
