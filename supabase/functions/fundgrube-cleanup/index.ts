// Raeumt die Fundgrube regelmaessig auf (Aufruf per Cron):
// 1) Abgelehnte Meldungen, die aelter als 14 Tage sind, werden samt Foto geloescht.
// 2) Verwaiste Fotos (aelter als 24 Stunden, gehoeren zu keiner Meldung) werden geloescht.
// Geschuetzt ueber den Header "x-cleanup-secret" (Secret: FUNDGRUBE_CLEANUP_SECRET).
import { createClient } from "npm:@supabase/supabase-js@2";

const REJECTED_MAX_AGE_DAYS = 14;
const ORPHAN_MIN_AGE_HOURS = 24;
const PAGE_SIZE = 1000;
const MAX_PAGES = 20;
const FILE_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/;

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

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") {
    return json({ success: false, error: "Nur POST erlaubt." }, 405);
  }

  const expected = Deno.env.get("FUNDGRUBE_CLEANUP_SECRET");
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

    const now = Date.now();
    const failed: string[] = [];
    let deletedRejected = 0;
    let deletedOrphans = 0;

    // 1) Alte abgelehnte Meldungen samt Foto loeschen.
    const rejectedCutoff = new Date(
      now - REJECTED_MAX_AGE_DAYS * 24 * 60 * 60 * 1000,
    ).toISOString();

    const { data: rejected, error: rejectedError } = await supabase
      .from("fundgrube_items")
      .select("id, image_path")
      .eq("status", "rejected")
      .lt("created_at", rejectedCutoff);

    if (rejectedError) throw rejectedError;

    for (const item of rejected ?? []) {
      try {
        const { error: photoError } = await supabase.storage
          .from("fundgrube")
          .remove([item.image_path]);
        if (photoError) throw photoError;

        const { data: deleted, error: deleteError } = await supabase
          .from("fundgrube_items")
          .delete()
          .eq("id", item.id)
          .eq("status", "rejected")
          .select("id");
        if (deleteError) throw deleteError;

        if (deleted && deleted.length > 0) deletedRejected++;
      } catch (error) {
        console.error(`Cleanup: Meldung ${item.id} fehlgeschlagen:`, error);
        failed.push(String(item.id));
      }
    }

    // 2) Verwaiste Fotos finden: erst alle referenzierten Pfade sammeln,
    //    dann den Bucket auflisten und vergleichen.
    const referenced = new Set<string>();
    for (let page = 0; page < MAX_PAGES; page++) {
      const { data: rows, error } = await supabase
        .from("fundgrube_items")
        .select("image_path")
        .range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);
      if (error) throw error;
      for (const row of rows ?? []) referenced.add(row.image_path);
      if (!rows || rows.length < PAGE_SIZE) break;
    }

    const orphanCutoff = now - ORPHAN_MIN_AGE_HOURS * 60 * 60 * 1000;
    const orphans: string[] = [];

    for (let page = 0; page < MAX_PAGES; page++) {
      const { data: objects, error } = await supabase.storage
        .from("fundgrube")
        .list("", {
          limit: PAGE_SIZE,
          offset: page * PAGE_SIZE,
          sortBy: { column: "created_at", order: "asc" },
        });
      if (error) throw error;

      for (const object of objects ?? []) {
        // Ordner haben keine id und werden uebersprungen.
        if (!object.name || object.id === null) continue;
        if (!FILE_PATTERN.test(object.name)) continue;
        if (referenced.has(object.name)) continue;

        const created = object.created_at ? Date.parse(object.created_at) : NaN;
        if (!Number.isFinite(created) || created > orphanCutoff) continue;

        orphans.push(object.name);
      }

      if (!objects || objects.length < PAGE_SIZE) break;
    }

    for (let i = 0; i < orphans.length; i += 100) {
      const batch = orphans.slice(i, i + 100);
      const { error } = await supabase.storage.from("fundgrube").remove(batch);
      if (error) {
        console.error("Cleanup: Verwaiste Fotos fehlgeschlagen:", error);
        failed.push(...batch);
      } else {
        deletedOrphans += batch.length;
      }
    }

    const success = failed.length === 0;
    return json(
      {
        success,
        deletedRejected,
        deletedOrphans,
        failed,
        timestamp: new Date(now).toISOString(),
      },
      success ? 200 : 207,
    );
  } catch (error) {
    console.error("fundgrube-cleanup:", error);
    return json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Unbekannter Fehler",
      },
      500,
    );
  }
});
