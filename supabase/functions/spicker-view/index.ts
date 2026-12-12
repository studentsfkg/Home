// Zeigt Spicker-Fotos aus dem privaten B2-Bucket (Präfix "spicker/").
// GET  ?key=spicker/<uuid>.<ext>  -> 302 auf kurz gültige B2-URL, NUR für
//                            freigegebene, nicht abgelaufene Beiträge (wie RLS).
//                            Redakteure/Admin (Login-JWT) sehen auch unveröffentlichte.
// POST { key }            -> Redakteure/Admin (Login-JWT): { url } für JEDES Foto
//                            (Vorschau für noch nicht freigegebene Beiträge).
// Secrets: B2_KEY_ID, B2_APP_KEY, B2_BUCKET.
import { createClient } from "npm:@supabase/supabase-js@2";

const KEY_PATTERN =
  /^spicker\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/;
const URL_TTL_SECONDS = 3600;
const B2_AUTH_URL = Deno.env.get("B2_AUTH_URL") ??
  "https://api.backblazeb2.com/b2api/v3/b2_authorize_account";

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

class ConfigError extends Error {}

type B2Auth = {
  apiUrl: string;
  downloadUrl: string;
  token: string;
  bucketId: string;
  bucketName: string;
  expires: number;
};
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
  // Backblaze liefert zwei Antwortformate (alt: Felder oben, neu: apiInfo.storageApi).
  const storage = j.apiInfo?.storageApi ?? j;
  const apiUrl: string = storage.apiUrl;
  const downloadUrl: string = storage.downloadUrl;
  const token: string = j.authorizationToken;
  const accountId: string = j.accountId;
  if (!apiUrl || !downloadUrl || !token) {
    throw new Error("Unerwartete B2-Antwort (apiUrl/downloadUrl fehlt).");
  }

  const lb = await fetch(apiUrl + "/b2api/v3/b2_list_buckets", {
    method: "POST",
    headers: { Authorization: token, "Content-Type": "application/json" },
    body: JSON.stringify({ accountId, bucketName }),
  });
  if (!lb.ok) throw new Error("B2-Bucket-Suche fehlgeschlagen (" + lb.status + ").");
  const buckets = (await lb.json()).buckets ?? [];
  const bucket = buckets.find((b: { bucketName: string }) =>
    b.bucketName === bucketName
  );
  if (!bucket) throw new ConfigError("B2-Bucket nicht gefunden: " + bucketName);

  authCache = {
    apiUrl,
    downloadUrl,
    token,
    bucketId: bucket.bucketId,
    bucketName,
    expires: Date.now() + 30 * 60 * 1000,
  };
  return authCache;
}

async function signedPhotoUrl(key: string): Promise<string> {
  const auth = await getB2Auth();
  const res = await fetch(
    auth.apiUrl + "/b2api/v3/b2_get_download_authorization",
    {
      method: "POST",
      headers: {
        Authorization: auth.token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        bucketId: auth.bucketId,
        fileNamePrefix: key,
        validDurationInSeconds: URL_TTL_SECONDS,
      }),
    },
  );
  if (!res.ok) {
    throw new Error("B2-Foto-Freigabe fehlgeschlagen (" + res.status + ").");
  }
  const dlToken = (await res.json()).authorizationToken;
  return auth.downloadUrl + "/file/" + auth.bucketName + "/" + key +
    "?Authorization=" + encodeURIComponent(dlToken);
}

function serviceClient() {
  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) throw new ConfigError("Server-Konfiguration fehlt.");
  return createClient(url, serviceKey, { auth: { persistSession: false } });
}

// Liefert die User-ID, wenn das Login-JWT zu einem Spicker-Redakteur gehört
// (der MainAdmin ist ebenfalls Redakteur). Sonst null.
async function editorUserId(req: Request): Promise<string | null> {
  const url = Deno.env.get("SUPABASE_URL");
  const anon = Deno.env.get("SUPABASE_ANON_KEY");
  const match = (req.headers.get("authorization") ?? "").match(
    /^Bearer\s+(.+)$/i,
  );
  if (!url || !anon || !match) return null;
  const client = createClient(url, anon, { auth: { persistSession: false } });
  const { data, error } = await client.auth.getUser(match[1]);
  if (error || !data.user) return null;
  const { data: editor } = await serviceClient()
    .from("schulnews_editors")
    .select("user_id")
    .eq("user_id", data.user.id)
    .maybeSingle();
  return editor ? data.user.id : null;
}

async function handle(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }

  try {
    if (req.method === "GET") {
      const key = new URL(req.url).searchParams.get("key") ?? "";
      if (!KEY_PATTERN.test(key)) {
        return json({ error: "Ungültiger Foto-Schlüssel." }, 400);
      }

      const supabase = serviceClient();
      const nowIso = new Date().toISOString();
      const { data, error } = await supabase
        .from("schulnews_articles")
        .select("id")
        .eq("image_path", key)
        .eq("status", "approved")
        .gt("expires_at", nowIso)
        .limit(1);
      if (error) throw error;

      const publicAllowed = (data ?? []).length > 0;
      const editorAllowed = publicAllowed || (await editorUserId(req)) !== null;
      if (!editorAllowed) return json({ error: "Foto nicht gefunden." }, 404);

      const location = await signedPhotoUrl(key);
      return new Response(null, {
        status: 302,
        headers: {
          ...CORS_HEADERS,
          Location: location,
          // Redaktions-Vorschau (noch nicht freigegeben) nicht öffentlich cachen.
          "Cache-Control": publicAllowed
            ? "public, max-age=600"
            : "private, max-age=600",
        },
      });
    }

    if (req.method === "POST") {
      if ((await editorUserId(req)) === null) {
        return json({ error: "Nicht autorisiert." }, 401);
      }
      const body = await req.json().catch(() => null);
      const key = typeof body?.key === "string" ? body.key : "";
      if (!KEY_PATTERN.test(key)) {
        return json({ error: "Ungültiger Foto-Schlüssel." }, 400);
      }
      const url = await signedPhotoUrl(key);
      return json({ url, expiresIn: URL_TTL_SECONDS });
    }

    return json({ error: "Nur GET oder POST erlaubt." }, 405);
  } catch (error) {
    console.error("spicker-view:", error);
    if (error instanceof ConfigError) {
      return json({ error: error.message }, 503);
    }
    return json({ error: "Foto konnte nicht bereitgestellt werden." }, 500);
  }
}

// PORT wird nur für lokale Tests gesetzt; auf Supabase läuft der Standard-Weg.
const testPort = Deno.env.get("PORT");
if (testPort) {
  Deno.serve({ port: Number(testPort) }, handle);
} else {
  Deno.serve(handle);
}
