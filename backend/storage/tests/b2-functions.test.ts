// Lokaler Integrationstest für die Edge Functions b2-view / b2-upload / b2-delete.
// Startet einen Mock-B2-Server und einen Mock-Supabase-Server und prüft die
// Funktionen als echte HTTP-Server (Unterprozesse). Kein Netz nötig.
// Aufruf:  deno run -A backend/storage/tests/b2-functions.test.ts

const ROOT = new URL("../../../", import.meta.url).pathname;
const FN_DIR = ROOT + "supabase/functions/";
const ADMIN_ID = "585afdaa-3699-417f-a13d-4d4f22d62874";
const BUCKET = "test-bucket";

const APPROVED_KEY = "11111111-1111-4111-8111-111111111111.jpg";
const PENDING_KEY = "22222222-2222-4222-8222-222222222222.png";
const OLD_KEY = "33333333-3333-4333-8333-333333333333.webp";
const UNKNOWN_KEY = "44444444-4444-4444-8444-444444444444.jpg";
const REJECTED_KEY = "55555555-5555-4555-8555-555555555555.jpg";
const ORPHAN_KEY = "66666666-6666-4666-8666-666666666666.png";
const YOUNG_ORPHAN_KEY = "77777777-7777-4777-8777-777777777777.webp";
const CLEANUP_SECRET = "cleanup-test-secret";

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6, 7, 8]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 1, 2]);
const WEBP = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 4, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38,
]);

let failures = 0;
let passes = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) {
    passes++;
    console.log("PASS: " + name);
  } else {
    failures++;
    console.log("FAIL: " + name + (detail ? " — " + detail : ""));
  }
}

// ---------- Mock-B2 ----------
type Version = {
  fileId: string;
  bytes: Uint8Array;
  contentType: string;
  uploadedAt: number;
};
const b2Files = new Map<string, Version[]>();
let b2UploadCount = 0;

async function sha1Hex(bytes: Uint8Array): Promise<string> {
  const d = await crypto.subtle.digest("SHA-1", bytes);
  return Array.from(new Uint8Array(d)).map((b) =>
    b.toString(16).padStart(2, "0")
  ).join("");
}

const b2Server = Deno.serve({ port: 0, hostname: "127.0.0.1" }, async (req) => {
  const url = new URL(req.url);
  const base = "http://127.0.0.1:" + (b2Server.addr as Deno.NetAddr).port;
  const path = url.pathname;
  const json = (o: unknown, status = 200) =>
    new Response(JSON.stringify(o), {
      status,
      headers: { "Content-Type": "application/json" },
    });

  if (path === "/b2api/v3/b2_authorize_account") {
    if (req.headers.get("authorization") !== "Basic " + btoa("kid:ksecret")) {
      return json({ code: "unauthorized" }, 401);
    }
    // Antwort im neuen Format (apiInfo.storageApi) — testet den Fallback.
    return json({
      accountId: "acc-1",
      authorizationToken: "tok-1",
      apiInfo: { storageApi: { apiUrl: base, downloadUrl: base } },
    });
  }

  // /upload und /file/... haben eigene Token (up-tok / dl-<key>).
  if (
    path.startsWith("/b2api/") &&
    req.headers.get("authorization") !== "tok-1"
  ) {
    return json({ code: "unauthorized" }, 401);
  }
  const body = path.startsWith("/b2api/")
    ? await req.json().catch(() => ({}))
    : {};

  if (path === "/b2api/v3/b2_list_buckets") {
    if (body.bucketName !== BUCKET) return json({ buckets: [] });
    return json({ buckets: [{ bucketId: "bid-1", bucketName: BUCKET }] });
  }
  if (path === "/b2api/v3/b2_get_download_authorization") {
    if (body.bucketId !== "bid-1") return json({ code: "bad" }, 400);
    if (body.validDurationInSeconds !== 3600) return json({ code: "bad" }, 400);
    return json({ authorizationToken: "dl-" + body.fileNamePrefix });
  }
  if (path === "/b2api/v3/b2_get_upload_url") {
    return json({ uploadUrl: base + "/upload", authorizationToken: "up-tok" });
  }
  if (path === "/upload") {
    if (req.headers.get("authorization") !== "up-tok") {
      return json({ code: "unauthorized" }, 401);
    }
    const name = decodeURIComponent(req.headers.get("x-bz-file-name") ?? "");
    const bytes = new Uint8Array(await req.arrayBuffer());
    const sha = await sha1Hex(bytes);
    if (req.headers.get("x-bz-content-sha1") !== sha) {
      return json({ code: "bad_sha1" }, 400);
    }
    const list = b2Files.get(name) ?? [];
    const fileId = "fid-" + (++b2UploadCount);
    list.push({
      fileId,
      bytes,
      contentType: req.headers.get("content-type") ?? "",
      uploadedAt: Date.now(),
    });
    b2Files.set(name, list);
    return json({ fileId, fileName: name });
  }
  if (path === "/b2api/v3/b2_list_file_versions") {
    const files: Array<Record<string, unknown>> = [];
    for (const [name, versions] of b2Files) {
      if (body.prefix && !name.startsWith(body.prefix)) continue;
      for (const v of versions) {
        files.push({
          fileId: v.fileId,
          fileName: name,
          uploadTimestamp: v.uploadedAt,
          action: "upload",
        });
      }
    }
    return json({ files, nextFileName: null, nextFileId: null });
  }
  if (path === "/b2api/v3/b2_delete_file_version") {
    const list = b2Files.get(body.fileName) ?? [];
    const rest = list.filter((v) => v.fileId !== body.fileId);
    if (rest.length) b2Files.set(body.fileName, rest);
    else b2Files.delete(body.fileName);
    return json({ fileId: body.fileId, fileName: body.fileName });
  }
  if (path.startsWith("/file/" + BUCKET + "/")) {
    const key = path.slice(("/file/" + BUCKET + "/").length);
    const token = url.searchParams.get("Authorization");
    if (token !== "dl-" + key) return json({ code: "unauthorized" }, 401);
    const list = b2Files.get(key);
    if (!list?.length) return json({ code: "not_found" }, 404);
    return new Response(list[list.length - 1].bytes, {
      headers: { "Content-Type": list[list.length - 1].contentType },
    });
  }
  return json({ code: "not_found", path }, 404);
});
const B2_BASE = "http://127.0.0.1:" + (b2Server.addr as Deno.NetAddr).port;

// ---------- Mock-Supabase (REST + Auth) ----------
const rows = [
  { id: "item-1", image_path: APPROVED_KEY, status: "approved", created_at: new Date().toISOString() },
  { id: "item-2", image_path: PENDING_KEY, status: "pending", created_at: new Date().toISOString() },
  { id: "item-3", image_path: OLD_KEY, status: "approved", created_at: new Date(Date.now() - 100 * 864e5).toISOString() },
  { id: "item-4", image_path: REJECTED_KEY, status: "rejected", created_at: new Date(Date.now() - 20 * 864e5).toISOString() },
];

const sbServer = Deno.serve({ port: 0, hostname: "127.0.0.1" }, async (req) => {
  const url = new URL(req.url);
  const json = (o: unknown, status = 200) =>
    new Response(JSON.stringify(o), {
      status,
      headers: { "Content-Type": "application/json" },
    });

  if (url.pathname === "/auth/v1/user") {
    const auth = req.headers.get("authorization") ?? "";
    if (auth === "Bearer admin-jwt") return json({ id: ADMIN_ID });
    if (auth === "Bearer user-jwt") return json({ id: "someone-else" });
    return json({ message: "invalid token" }, 401);
  }
  if (url.pathname === "/rest/v1/fundgrube_items") {
    const p = url.searchParams;
    const eq = (field: string) => {
      const v = p.get(field);
      return v?.startsWith("eq.") ? v.slice(3) : null;
    };
    const key = eq("image_path");
    const status = eq("status");
    const id = eq("id");
    const gte = p.get("created_at")?.startsWith("gte.")
      ? p.get("created_at")!.slice(4)
      : null;
    const lt = p.get("created_at")?.startsWith("lt.")
      ? p.get("created_at")!.slice(3)
      : null;
    const matches = rows.filter((r) =>
      (!key || r.image_path === key) &&
      (!status || r.status === status) &&
      (!id || r.id === id) &&
      (!gte || r.created_at >= gte) &&
      (!lt || r.created_at < lt)
    );

    if (req.method === "DELETE") {
      for (const m of matches) rows.splice(rows.indexOf(m), 1);
      return json(matches.map((r) => ({ id: r.id })));
    }

    const select = p.get("select") ?? "id";
    const offset = Number(p.get("offset") ?? 0);
    const limit = Number(p.get("limit") ?? 1000);
    const out = matches.slice(offset, offset + limit).map((r) => {
      const o: Record<string, unknown> = {};
      for (const field of select.split(",")) o[field.trim()] = (r as Record<string, unknown>)[field.trim()];
      return o;
    });
    return json(out);
  }
  return json({ message: "not found" }, 404);
});
const SB_BASE = "http://127.0.0.1:" + (sbServer.addr as Deno.NetAddr).port;

// ---------- Funktionen als Unterprozesse starten ----------
const children: Deno.ChildProcess[] = [];

async function startFn(
  name: string,
  port: number,
  extraEnv: Record<string, string> = {},
): Promise<string> {
  const cmd = new Deno.Command(Deno.execPath(), {
    args: ["run", "-A", "--no-check", FN_DIR + name + "/index.ts"],
    env: {
      PORT: String(port),
      B2_AUTH_URL: B2_BASE + "/b2api/v3/b2_authorize_account",
      B2_KEY_ID: "kid",
      B2_APP_KEY: "ksecret",
      B2_BUCKET: BUCKET,
      SUPABASE_URL: SB_BASE,
      SUPABASE_ANON_KEY: "anon-key",
      SUPABASE_SERVICE_ROLE_KEY: "service-key",
      FUNDGRUBE_ADMIN_ID: ADMIN_ID,
      FUNDGRUBE_CLEANUP_SECRET: CLEANUP_SECRET,
      ...extraEnv,
    },
    stdout: "piped",
    stderr: "piped",
  });
  const child = cmd.spawn();
  children.push(child);
  const base = "http://127.0.0.1:" + port;
  for (let i = 0; i < 100; i++) {
    try {
      await fetch(base + "/", { method: "OPTIONS" });
      return base;
    } catch {
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  throw new Error(name + " wurde nicht erreichbar");
}

const VIEW = await startFn("b2-view", 18401);
const UPLOAD = await startFn("b2-upload", 18402);
const DELETE = await startFn("b2-delete", 18403);
const UPLOAD_NOKEY = await startFn("b2-upload", 18404, { B2_KEY_ID: "" });
const CLEANUP = await startFn("b2-cleanup", 18405);

function formWith(bytes: Uint8Array, type: string, filename = "foto.jpg"): FormData {
  const f = new FormData();
  f.append("file", new File([bytes], filename, { type }));
  return f;
}

// ---------- b2-upload ----------
{
  const r = await fetch(UPLOAD + "/", { method: "OPTIONS" });
  check("upload: OPTIONS/CORS", r.status === 200 &&
    r.headers.get("access-control-allow-origin") === "*");
  await r.body?.cancel();

  const r2 = await fetch(UPLOAD + "/", {
    method: "POST",
    body: formWith(JPEG, "image/jpeg"),
  });
  const j2 = await r2.json();
  check("upload: JPEG angenommen", r2.status === 200 &&
    /^[0-9a-f-]{36}\.jpg$/.test(j2.key ?? ""), JSON.stringify(j2));
  check("upload: Datei liegt in B2", b2Files.has(j2.key) &&
    b2Files.get(j2.key)![0].contentType === "image/jpeg");

  const r3 = await fetch(UPLOAD + "/", {
    method: "POST",
    body: formWith(PNG, "image/png", "x.png"),
  });
  const j3 = await r3.json();
  check("upload: PNG → .png", r3.status === 200 && /\.png$/.test(j3.key ?? ""));

  const r4 = await fetch(UPLOAD + "/", {
    method: "POST",
    body: formWith(WEBP, "image/webp", "x.webp"),
  });
  const j4 = await r4.json();
  check("upload: WebP → .webp", r4.status === 200 && /\.webp$/.test(j4.key ?? ""));

  const r5 = await fetch(UPLOAD + "/", {
    method: "POST",
    body: formWith(new TextEncoder().encode("kein bild"), "image/jpeg"),
  });
  await r5.body?.cancel();
  check("upload: falscher Datei-Header → 415", r5.status === 415);

  const big = new Uint8Array(3 * 1024 * 1024 + 1);
  big.set(JPEG);
  const r6 = await fetch(UPLOAD + "/", {
    method: "POST",
    body: formWith(big, "image/jpeg"),
  });
  await r6.body?.cancel();
  check("upload: > 3 MB → 413", r6.status === 413);

  const r7 = await fetch(UPLOAD + "/", {
    method: "POST",
    body: formWith(new Uint8Array(0), "image/jpeg"),
  });
  await r7.body?.cancel();
  check("upload: leere Datei → 400", r7.status === 400);

  const r8 = await fetch(UPLOAD + "/", { method: "POST", body: new FormData() });
  await r8.body?.cancel();
  check("upload: Feld 'file' fehlt → 400", r8.status === 400);

  const r9 = await fetch(UPLOAD + "/", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
  });
  await r9.body?.cancel();
  check("upload: kein multipart → 400", r9.status === 400);

  const r10 = await fetch(UPLOAD + "/");
  await r10.body?.cancel();
  check("upload: GET → 405", r10.status === 405);

  const r11 = await fetch(UPLOAD + "/", {
    method: "POST",
    body: formWith(new TextEncoder().encode("GIF89a...."), "image/gif"),
  });
  await r11.body?.cancel();
  check("upload: GIF abgelehnt → 415", r11.status === 415);

  const r12 = await fetch(UPLOAD_NOKEY + "/", {
    method: "POST",
    body: formWith(JPEG, "image/jpeg"),
  });
  const j12 = await r12.json();
  check("upload: ohne Schlüssel → 503 mit Klartext", r12.status === 503 &&
    (j12.error ?? "").includes("B2-Schlüssel"), JSON.stringify(j12));
}

// ---------- b2-view ----------
{
  const r = await fetch(VIEW + "/?key=" + APPROVED_KEY, { redirect: "manual" });
  await r.body?.cancel();
  const loc = r.headers.get("location") ?? "";
  check("view: freigegebenes Foto → 302", r.status === 302 &&
    loc.includes("/file/" + BUCKET + "/" + APPROVED_KEY), "status=" + r.status);
  check("view: öffentlich cachebar", (r.headers.get("cache-control") ?? "")
    .includes("public"));

  // Foto erst hochladen, dann über die Redirect-URL holen.
  const up = await fetch(UPLOAD + "/", {
    method: "POST",
    body: formWith(JPEG, "image/jpeg"),
  });
  const { key: liveKey } = await up.json();
  // Mock-DB kennt den Key nicht; für den Download-Test direkt B2-URL prüfen:
  const dl = B2_BASE + "/file/" + BUCKET + "/" + liveKey + "?Authorization=dl-" +
    liveKey;
  const dlRes = await fetch(dl);
  const dlBytes = new Uint8Array(await dlRes.arrayBuffer());
  check("view: B2-Download liefert Original", dlRes.status === 200 &&
    dlBytes.length === JPEG.length && dlBytes[0] === 0xff);

  const r2 = await fetch(VIEW + "/?key=" + PENDING_KEY, { redirect: "manual" });
  await r2.body?.cancel();
  check("view: nicht freigegeben → 404 (anon)", r2.status === 404);

  const r3 = await fetch(VIEW + "/?key=" + PENDING_KEY, {
    redirect: "manual",
    headers: { Authorization: "Bearer admin-jwt" },
  });
  await r3.body?.cancel();
  check("view: Admin sieht unveröffentlichtes Foto", r3.status === 302 &&
    (r3.headers.get("cache-control") ?? "").includes("private"));

  const r4 = await fetch(VIEW + "/?key=" + OLD_KEY, { redirect: "manual" });
  await r4.body?.cancel();
  check("view: älter als 90 Tage → 404", r4.status === 404);

  const r5 = await fetch(VIEW + "/?key=" + UNKNOWN_KEY, { redirect: "manual" });
  await r5.body?.cancel();
  check("view: unbekanntes Foto → 404", r5.status === 404);

  const r6 = await fetch(VIEW + "/?key=../../etc/passwd");
  await r6.body?.cancel();
  check("view: kaputter Schlüssel → 400", r6.status === 400);

  const r7 = await fetch(VIEW + "/", {
    method: "POST",
    headers: { Authorization: "Bearer admin-jwt", "Content-Type": "application/json" },
    body: JSON.stringify({ key: PENDING_KEY }),
  });
  const j7 = await r7.json();
  check("view: Admin-POST liefert URL", r7.status === 200 &&
    (j7.url ?? "").includes(PENDING_KEY), JSON.stringify(j7));

  const r8 = await fetch(VIEW + "/", {
    method: "POST",
    headers: { Authorization: "Bearer user-jwt", "Content-Type": "application/json" },
    body: JSON.stringify({ key: PENDING_KEY }),
  });
  await r8.body?.cancel();
  check("view: Nicht-Admin-POST → 401", r8.status === 401);

  const r9 = await fetch(VIEW + "/", { method: "POST", body: "{}" });
  await r9.body?.cancel();
  check("view: POST ohne Login → 401", r9.status === 401);
}

// ---------- b2-delete ----------
{
  // Zwei Versionen derselben Datei anlegen (über den Upload-Mock).
  for (let i = 0; i < 2; i++) {
    const r = await fetch(UPLOAD + "/", {
      method: "POST",
      body: formWith(PNG, "image/png"),
    });
    await r.body?.cancel();
  }
  const victim = [...b2Files.keys()].find((k) =>
    k.endsWith(".png") && b2Files.get(k)!.length >= 1
  )!;
  // Zweite Version gezielt anlegen:
  const up2 = await fetch(B2_BASE + "/upload", {
    method: "POST",
    headers: {
      Authorization: "up-tok",
      "X-Bz-File-Name": victim,
      "X-Bz-Content-Sha1": await sha1Hex(PNG),
      "Content-Type": "image/png",
    },
    body: PNG,
  });
  await up2.body?.cancel();

  const r = await fetch(DELETE + "/", {
    method: "POST",
    headers: { Authorization: "Bearer admin-jwt", "Content-Type": "application/json" },
    body: JSON.stringify({ key: victim }),
  });
  const j = await r.json();
  check("delete: Admin löscht alle Versionen", r.status === 200 &&
    j.deleted === 2 && !b2Files.has(victim), JSON.stringify(j));

  const r2 = await fetch(DELETE + "/", {
    method: "POST",
    headers: { Authorization: "Bearer user-jwt", "Content-Type": "application/json" },
    body: JSON.stringify({ key: APPROVED_KEY }),
  });
  await r2.body?.cancel();
  check("delete: Nicht-Admin → 401", r2.status === 401);

  const r3 = await fetch(DELETE + "/", {
    method: "POST",
    headers: { Authorization: "Bearer admin-jwt", "Content-Type": "application/json" },
    body: JSON.stringify({ key: "kein-key" }),
  });
  await r3.body?.cancel();
  check("delete: kaputter Schlüssel → 400", r3.status === 400);

  const r4 = await fetch(DELETE + "/");
  await r4.body?.cancel();
  check("delete: GET → 405", r4.status === 405);
}

// ---------- b2-cleanup ----------
{
  // Fotos für die Aufräum-Tests direkt im Mock-B2 ablegen.
  async function seedB2(key: string, bytes: Uint8Array, type: string, ageMs: number) {
    const r = await fetch(B2_BASE + "/upload", {
      method: "POST",
      headers: {
        Authorization: "up-tok",
        "X-Bz-File-Name": key,
        "X-Bz-Content-Sha1": await sha1Hex(bytes),
        "Content-Type": type,
      },
      body: bytes,
    });
    await r.body?.cancel();
    const list = b2Files.get(key)!;
    list[list.length - 1].uploadedAt = Date.now() - ageMs;
  }

  await seedB2(REJECTED_KEY, JPEG, "image/jpeg", 20 * 864e5); // abgelehnt, alt
  await seedB2(REJECTED_KEY, JPEG, "image/jpeg", 20 * 864e5); // zweite Version
  await seedB2(APPROVED_KEY, JPEG, "image/jpeg", 2 * 864e5); // referenziert
  await seedB2(ORPHAN_KEY, PNG, "image/png", 25 * 3600e3); // verwaist, alt
  await seedB2(YOUNG_ORPHAN_KEY, WEBP, "image/webp", 1 * 3600e3); // verwaist, jung

  const r0 = await fetch(CLEANUP + "/", { method: "POST" });
  await r0.body?.cancel();
  check("cleanup: ohne Secret → 401", r0.status === 401);

  const r0b = await fetch(CLEANUP + "/", {
    method: "POST",
    headers: { "x-cleanup-secret": "falsch" },
  });
  await r0b.body?.cancel();
  check("cleanup: falsches Secret → 401", r0b.status === 401);

  const r0c = await fetch(CLEANUP + "/");
  await r0c.body?.cancel();
  check("cleanup: GET → 405", r0c.status === 405);

  const r = await fetch(CLEANUP + "/", {
    method: "POST",
    headers: { "x-cleanup-secret": CLEANUP_SECRET },
  });
  const j = await r.json();
  check("cleanup: läuft durch", r.status === 200 && j.success === true, JSON.stringify(j));
  check("cleanup: alte abgelehnte Meldung gelöscht", j.deletedRejected === 1 &&
    !rows.some((x) => x.id === "item-4"));
  check("cleanup: Foto der abgelehnten Meldung weg (beide Versionen)", !b2Files.has(REJECTED_KEY));
  check("cleanup: altes verwaistes Foto gelöscht", j.deletedOrphans >= 1 &&
    !b2Files.has(ORPHAN_KEY));
  check("cleanup: referenziertes Foto bleibt", b2Files.has(APPROVED_KEY));
  check("cleanup: junges verwaistes Foto bleibt", b2Files.has(YOUNG_ORPHAN_KEY));

  // Zweiter Lauf: nichts mehr zu tun.
  const r2 = await fetch(CLEANUP + "/", {
    method: "POST",
    headers: { "x-cleanup-secret": CLEANUP_SECRET },
  });
  const j2 = await r2.json();
  check("cleanup: zweiter Lauf ist leer", r2.status === 200 &&
    j2.deletedRejected === 0 && j2.deletedOrphans === 0, JSON.stringify(j2));
}

// ---------- Aufräumen ----------
for (const c of children) {
  try {
    c.kill("SIGTERM");
  } catch { /* schon tot */ }
}
await Promise.all(children.map((c) => c.status.catch(() => null)));
await b2Server.shutdown();
await sbServer.shutdown();

console.log("\n" + passes + " PASS / " + failures + " FAIL");
if (failures > 0) Deno.exit(1);
