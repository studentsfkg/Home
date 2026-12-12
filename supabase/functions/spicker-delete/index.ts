// Löscht ein Spicker-Foto aus dem privaten B2-Bucket (alle Versionen).
// POST { key }  ->  Antwort: { deleted: <Anzahl> }
//   * MainAdmin (SPICKER_ADMIN_ID): darf jedes Spicker-Foto löschen.
//   * Redakteur: darf NUR ein Foto löschen, das zu KEINEM Beitrag gehört
//     (Aufräumen nach fehlgeschlagenem Einreichen). Gehört es zu einem
//     Beitrag, darf nur der Admin löschen.
// Secrets: B2_KEY_ID, B2_APP_KEY, B2_BUCKET, SPICKER_ADMIN_ID.
import { createClient } from "npm:@supabase/supabase-js@2";

const KEY_PATTERN =
  /^spicker\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/;
const B2_AUTH_URL = Deno.env.get("B2_AUTH_URL") ??
  "https://api.backblazeb2.com/b2api/v3/b2_authorize_account";

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

class ConfigError extends Error {}

type B2Auth = { apiUrl: string; token: string; bucketId: string; expires: number };
let authCache: B2Auth | null = null;

function json(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...CORS_HEADERS,
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
}

async function getB2Auth(): Promise<B2Auth> {
  if (authCache && authCache.expires > Date.now()) return authCache;

  const keyId = Deno.env.get("B2_KEY_ID");
  const appKey = Deno.env.get("B2_APP_KEY");
  const bucketName = Deno.env.get("B2_BUCKET");
  if (!keyId || !appKey || !bucketName) {
    throw new ConfigError(
      "Der Foto-Speicher ist noch nicht fertig eingerichtet (B2-Schlüssel fehlen in Supabase).",
    );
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
  if (!bucket) throw new ConfigError("B2-Bucket nicht gefunden: " + bucketName);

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
export async function deleteAllVersions(
  auth: B2Auth,
  key: string,
): Promise<number> {
  let deleted = 0;
  let startFileName: string | undefined;
  let startFileId: string | undefined;
  for (let page = 0; page < 20; page++) {
    const body: Record<string, unknown> = {
      bucketId: auth.bucketId,
      prefix: key,
      maxFileCount: 1000,
    };
    if (startFileName) body.startFileName = startFileName;
    if (startFileId) body.startFileId = startFileId;
    const res = await b2Post(auth, "b2_list_file_versions", body);
    const files = (res.files ?? []) as Array<
      { fileId: string; fileName: string }
    >;
    for (const f of files) {
      if (f.fileName !== key) continue;
      await b2Post(auth, "b2_delete_file_version", {
        fileId: f.fileId,
        fileName: f.fileName,
      });
      deleted++;
    }
    startFileName = res.nextFileName as string | undefined ?? undefined;
    startFileId = res.nextFileId as string | undefined ?? undefined;
    if (!startFileName) break;
  }
  return deleted;
}

function serviceClient() {
  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) throw new ConfigError("Server-Konfiguration fehlt.");
  return createClient(url, serviceKey, { auth: { persistSession: false } });
}

async function requestUserId(req: Request): Promise<string | null> {
  const url = Deno.env.get("SUPABASE_URL");
  const anon = Deno.env.get("SUPABASE_ANON_KEY");
  const match = (req.headers.get("authorization") ?? "").match(
    /^Bearer\s+(.+)$/i,
  );
  if (!url || !anon || !match) return null;
  const client = createClient(url, anon, { auth: { persistSession: false } });
  const { data, error } = await client.auth.getUser(match[1]);
  return !error && data.user ? data.user.id : null;
}

async function handle(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }
  if (req.method !== "POST") {
    return json({ error: "Nur POST erlaubt." }, 405);
  }

  try {
    const body = await req.json().catch(() => null);
    const key = typeof body?.key === "string" ? body.key : "";
    if (!KEY_PATTERN.test(key)) {
      return json({ error: "Ungültiger Foto-Schlüssel." }, 400);
    }

    const userId = await requestUserId(req);
    if (!userId) return json({ error: "Nicht autorisiert." }, 401);

    const adminId = Deno.env.get("SPICKER_ADMIN_ID");
    const isAdmin = !!adminId && userId === adminId;

    if (!isAdmin) {
      // Nicht-Admin: muss Redakteur sein und darf nur verwaiste Fotos löschen.
      const supabase = serviceClient();
      const { data: editor } = await supabase
        .from("schulnews_editors")
        .select("user_id")
        .eq("user_id", userId)
        .maybeSingle();
      if (!editor) return json({ error: "Nicht autorisiert." }, 401);

      const { data: referenced, error: refError } = await supabase
        .from("schulnews_articles")
        .select("id")
        .eq("image_path", key)
        .limit(1);
      if (refError) throw refError;
      if ((referenced ?? []).length > 0) {
        return json(
          { error: "Dieses Foto gehört zu einem Beitrag und darf nur vom Admin gelöscht werden." },
          403,
        );
      }
    }

    const auth = await getB2Auth();
    const deleted = await deleteAllVersions(auth, key);
    return json({ deleted });
  } catch (error) {
    console.error("spicker-delete:", error);
    if (error instanceof ConfigError) {
      return json({ error: error.message }, 503);
    }
    return json({ error: "Foto konnte nicht gelöscht werden." }, 500);
  }
}

// PORT wird nur für lokale Tests gesetzt; auf Supabase läuft der Standard-Weg.
const testPort = Deno.env.get("PORT");
if (testPort) {
  Deno.serve({ port: Number(testPort) }, handle);
} else {
  Deno.serve(handle);
}
