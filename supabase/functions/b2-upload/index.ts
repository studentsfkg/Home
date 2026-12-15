// Nimmt ein Fundsachen-Foto entgegen und legt es im privaten B2-Bucket ab.
// POST ( multipart/form-data, Feld "file" )  ->  { key: "<uuid>.<ext>" }
// Der Dateiname wird IMMER serverseitig erzeugt (UUID) – nie vom Browser.
// Prüfungen: Typ (JPG/PNG/WebP, auch per Datei-Header), Größe max. 3 MB.
// Danach trägt der Browser die Meldung mit image_path = key in die DB ein.
// Rate-Limit: max. 20 Uploads pro Gerät und Tag (Hash aus IP + User-Agent).
// Secrets: B2_KEY_ID, B2_APP_KEY, B2_BUCKET, SUPABASE_SERVICE_ROLE_KEY.
import { createClient } from "npm:@supabase/supabase-js@2";

const MAX_BYTES = 3 * 1024 * 1024;
const B2_AUTH_URL = Deno.env.get("B2_AUTH_URL") ??
  "https://api.backblazeb2.com/b2api/v3/b2_authorize_account";

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const TYPES: Record<string, { ext: string; magic: number[] }> = {
  "image/jpeg": { ext: "jpg", magic: [0xff, 0xd8, 0xff] },
  "image/png": { ext: "png", magic: [0x89, 0x50, 0x4e, 0x47] },
  "image/webp": { ext: "webp", magic: [0x52, 0x49, 0x46, 0x46] }, // RIFF
};

class ConfigError extends Error {}

type B2Auth = {
  apiUrl: string;
  token: string;
  bucketId: string;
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
  const storage = j.apiInfo?.storageApi ?? j;
  const apiUrl: string = storage.apiUrl;
  const token: string = j.authorizationToken;
  const accountId: string = j.accountId;
  if (!apiUrl || !token) {
    throw new Error("Unerwartete B2-Antwort (apiUrl fehlt).");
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
    token,
    bucketId: bucket.bucketId,
    expires: Date.now() + 30 * 60 * 1000,
  };
  return authCache;
}

function looksLikeImage(bytes: Uint8Array, type: string): boolean {
  const magic = TYPES[type]?.magic;
  if (!magic) return false;
  if (bytes.length < magic.length) return false;
  for (let i = 0; i < magic.length; i++) {
    if (bytes[i] !== magic[i]) return false;
  }
  // WebP: zusätzlich "WEBP" an Position 8 prüfen.
  if (type === "image/webp") {
    const tag = [0x57, 0x45, 0x42, 0x50];
    if (bytes.length < 12) return false;
    for (let i = 0; i < 4; i++) {
      if (bytes[8 + i] !== tag[i]) return false;
    }
  }
  return true;
}

async function uploadToB2(
  key: string,
  bytes: Uint8Array<ArrayBuffer>,
  contentType: string,
): Promise<void> {
  const auth = await getB2Auth();

  const upRes = await fetch(auth.apiUrl + "/b2api/v3/b2_get_upload_url", {
    method: "POST",
    headers: { Authorization: auth.token, "Content-Type": "application/json" },
    body: JSON.stringify({ bucketId: auth.bucketId }),
  });
  if (!upRes.ok) {
    throw new Error("B2-Upload-Vorbereitung fehlgeschlagen (" + upRes.status + ").");
  }
  const up = await upRes.json();

  const sha1Buf = await crypto.subtle.digest("SHA-1", bytes);
  const sha1 = Array.from(new Uint8Array(sha1Buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

  const put = await fetch(up.uploadUrl, {
    method: "POST",
    headers: {
      Authorization: up.authorizationToken,
      "X-Bz-File-Name": encodeURIComponent(key),
      "Content-Type": contentType,
      "X-Bz-Content-Sha1": sha1,
    },
    body: bytes,
  });
  if (!put.ok) {
    throw new Error("B2-Upload fehlgeschlagen (" + put.status + ").");
  }
}

// Rate-Limit pro Gerät und Tag. Fail-open: bei Störungen der DB wird der
// Upload erlaubt (verfügbarkeit schlägt Drosselung), nur der Zähler fehlt.
const RATE_LIMIT_PER_DAY = 20;

async function rateLimited(req: Request): Promise<boolean> {
  try {
    const url = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !serviceKey) return false;
    const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() ||
      "?";
    const ua = req.headers.get("user-agent") ?? "?";
    const digest = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(ip + "|" + ua),
    );
    const deviceHash = Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    const supabase = createClient(url, serviceKey, {
      auth: { persistSession: false },
    });
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const { count, error } = await supabase
      .from("upload_rate")
      .select("id", { count: "exact", head: true })
      .eq("ip_hash", deviceHash)
      .gte("created_at", since);
    if (error) return false;
    if ((count ?? 0) >= RATE_LIMIT_PER_DAY) return true;
    await supabase.from("upload_rate").insert({ ip_hash: deviceHash });
    return false;
  } catch {
    return false;
  }
}

async function handle(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }
  if (req.method !== "POST") {
    return json({ error: "Nur POST erlaubt." }, 405);
  }

  if (await rateLimited(req)) {
    return json(
      { error: "Zu viele Uploads. Bitte versuche es später erneut." },
      429,
    );
  }

  try {
    const contentType = (req.headers.get("content-type") ?? "").toLowerCase();
    if (!contentType.includes("multipart/form-data")) {
      return json({ error: "Bitte das Foto als Formular (Feld 'file') senden." }, 400);
    }

    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) {
      return json({ error: "Kein Foto gefunden (Feld 'file' fehlt)." }, 400);
    }
    if (file.size === 0) {
      return json({ error: "Das Foto ist leer." }, 400);
    }
    if (file.size > MAX_BYTES) {
      return json({ error: "Das Foto darf maximal 3 MB groß sein." }, 413);
    }
    const type = (file.type || "").toLowerCase();
    if (!TYPES[type]) {
      return json({ error: "Bitte verwende JPG, PNG oder WebP." }, 415);
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!looksLikeImage(bytes, type)) {
      return json(
        { error: "Die Datei passt nicht zum angegebenen Bildformat." },
        415,
      );
    }

    const key = crypto.randomUUID() + "." + TYPES[type].ext;
    await uploadToB2(key, bytes, type);

    return json({ key });
  } catch (error) {
    console.error("b2-upload:", error);
    if (error instanceof ConfigError) {
      return json({ error: error.message }, 503);
    }
    return json({ error: "Das Foto konnte nicht hochgeladen werden." }, 500);
  }
}

// PORT wird nur für lokale Tests gesetzt; auf Supabase läuft der Standard-Weg.
const testPort = Deno.env.get("PORT");
if (testPort) {
  Deno.serve({ port: Number(testPort) }, handle);
} else {
  Deno.serve(handle);
}
