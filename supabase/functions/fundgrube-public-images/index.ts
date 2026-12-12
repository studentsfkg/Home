// Liefert signierte Foto-URLs, aber NUR fuer freigegebene (approved) Fundmeldungen.
// Batch-Aufruf:  { "item_ids": ["<uuid>", ...] }  ->  { "signedUrls": { "<uuid>": "<url>" } }
// Einzelaufruf (abwaertskompatibel): { "item_id": "<uuid>" } -> zusaetzlich { "signedUrl": "<url>" }
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const MAX_IDS = 100;
const URL_TTL_SECONDS = 600;
const PUBLIC_WINDOW_DAYS = 90;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }

  if (req.method !== "POST") {
    return json({ error: "Nur POST erlaubt." }, 405);
  }

  try {
    const body = (await req.json().catch(() => null)) as
      | { item_id?: unknown; item_ids?: unknown }
      | null;

    const rawIds: unknown[] = Array.isArray(body?.item_ids)
      ? (body.item_ids as unknown[])
      : typeof body?.item_id === "string"
        ? [body.item_id]
        : [];

    const ids = [
      ...new Set(
        rawIds.filter(
          (id): id is string => typeof id === "string" && UUID_PATTERN.test(id),
        ),
      ),
    ].slice(0, MAX_IDS);

    if (ids.length === 0) {
      return json({ signedUrls: {} });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !serviceKey) {
      throw new Error("Server-Konfiguration fehlt.");
    }

    const supabase = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false },
    });

    // Gleiche Regel wie die oeffentliche RLS-Policy:
    // nur freigegebene Meldungen der letzten 90 Tage.
    const windowStart = new Date(
      Date.now() - PUBLIC_WINDOW_DAYS * 24 * 60 * 60 * 1000,
    ).toISOString();

    const { data: items, error: itemsError } = await supabase
      .from("fundgrube_items")
      .select("id, image_path")
      .in("id", ids)
      .eq("status", "approved")
      .gte("created_at", windowStart);

    if (itemsError) throw itemsError;
    if (!items || items.length === 0) {
      return json({ signedUrls: {} });
    }

    // Alle Fotos in EINEM Rutsch signieren statt pro Fundstueck.
    const { data: signed, error: signError } = await supabase.storage
      .from("fundgrube")
      .createSignedUrls(
        items.map((item) => item.image_path),
        URL_TTL_SECONDS,
      );

    if (signError) throw signError;

    const urlByPath = new Map<string, string>();
    for (const entry of signed ?? []) {
      if (entry.path && entry.signedUrl && !entry.error) {
        urlByPath.set(entry.path, entry.signedUrl);
      }
    }

    const signedUrls: Record<string, string> = {};
    for (const item of items) {
      const url = urlByPath.get(item.image_path);
      if (url) signedUrls[item.id] = url;
    }

    const response: Record<string, unknown> = { signedUrls };

    // Abwaertskompatibel: alter Einzelaufruf bekommt weiter "signedUrl".
    if (typeof body?.item_id === "string" && signedUrls[body.item_id]) {
      response.signedUrl = signedUrls[body.item_id];
    }

    return json(response);
  } catch (error) {
    console.error("fundgrube-public-images:", error);
    return json({ error: "Fotos konnten nicht bereitgestellt werden." }, 500);
  }
});
