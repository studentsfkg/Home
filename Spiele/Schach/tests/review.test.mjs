// Tests für die KI-Partie-Review (review.js): Sichtbarkeit, Anfrage,
// Maskierung der KI-Antwort und die vier Oberflächen-Zustände.
//
// Einmalig nötig:  npm install jsdom
// Aufruf:          node Spiele/Schach/tests/review.test.mjs

import { fileURLToPath } from "node:url";
import path from "node:path";
import { createRequire } from "node:module";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const require = createRequire(import.meta.url);

let JSDOM;
try {
  ({ JSDOM } = require("jsdom"));
} catch {
  try {
    ({ JSDOM } = require("/tmp/domtest/node_modules/jsdom"));
  } catch {
    console.error("jsdom fehlt. Bitte einmalig: npm install jsdom");
    process.exit(1);
  }
}

const { reviewButtonVisible, requestReview, reviewToHTML, renderReviewInto } =
  await import(path.join(root, "review.js"));

let pass = 0;
let fail = 0;
function check(name, condition, extra = "") {
  if (condition) { pass++; console.log(`  PASS  ${name}`); }
  else { fail++; console.log(`  FAIL  ${name} ${extra}`); }
}

// ---------- Sichtbarkeit des Buttons ----------

check("Sichtbar: Online + Partie beendet + Sitzung",
  reviewButtonVisible({ mode: "online", finished: "Weiß gewinnt.", hasSession: true }) === true);
check("Unsichtbar im Bot-Modus",
  reviewButtonVisible({ mode: "bot", finished: "x", hasSession: true }) === false);
check("Unsichtbar im lokalen Modus",
  reviewButtonVisible({ mode: "local", finished: "x", hasSession: true }) === false);
check("Unsichtbar ohne Sitzung",
  reviewButtonVisible({ mode: "online", finished: "x", hasSession: false }) === false);
check("Unsichtbar bei laufender Partie",
  reviewButtonVisible({ mode: "online", finished: false, hasSession: true }) === false);

// ---------- requestReview ----------

{
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    return {
      ok: true,
      json: async () => ({ review: { gesamteindruck: "Super Partie." }, model: "gemini-3.6-flash" })
    };
  };
  const data = await requestReview("ABC234", "a".repeat(48), fetchImpl);
  check("Antwort wird zurückgeliefert", data.review.gesamteindruck === "Super Partie.");
  check("Ziel ist die chess-review-Function", calls[0].url.endsWith("/functions/v1/chess-review"));
  const payload = JSON.parse(calls[0].options.body);
  check("Sendet code + token", payload.code === "ABC234" && payload.token === "a".repeat(48));
  check("Sendet apikey + Authorization",
    typeof calls[0].options.headers.apikey === "string" &&
    calls[0].options.headers.Authorization.startsWith("Bearer "));
  check("Sendet POST", calls[0].options.method === "POST");
}

{
  const fetchImpl = async () => ({
    ok: false,
    status: 409,
    json: async () => ({ error: "Für dieses Spiel gibt es von dir schon ein Review." })
  });
  try {
    await requestReview("ABC234", "a".repeat(48), fetchImpl);
    check("Serverfehler wirft einen Fehler", false);
  } catch (error) {
    check("Serverfehler wirft einen Fehler",
      error.status === 409 && error.message.includes("schon ein Review"));
  }
}

{
  const fetchImpl = async () => { throw new Error("offline"); };
  try {
    await requestReview("ABC234", "a".repeat(48), fetchImpl);
    check("Netzwerkfehler wirft einen Fehler", false);
  } catch (error) {
    check("Netzwerkfehler wirft einen Fehler", error.network === true && error.message.length > 0);
  }
}

{
  const fetchImpl = async () => ({ ok: false, status: 502, json: async () => ({}) });
  try {
    await requestReview("ABC234", "a".repeat(48), fetchImpl);
    check("Leere Fehlermeldung bekommt Ersatztext", false);
  } catch (error) {
    check("Leere Fehlermeldung bekommt Ersatztext",
      error.status === 502 && error.message === "Der Server hat nicht geantwortet.");
  }
}

// ---------- reviewToHTML (Maskierung fremder KI-Texte) ----------

{
  const html = reviewToHTML({
    gesamteindruck: '<img src=x onerror="alert(1)"> und & mehr',
    schluesselmomente: [{ zug: '<script>böse()</script>', erklaerung: "<b>fett</b>" }],
    fehler: [],
    lernpunkte: ['"><iframe src=evil>']
  });
  check("Kein rohes Tag im HTML", !html.includes("<img") && !html.includes("<script") && !html.includes("<iframe") && !html.includes("<b>"));
  check("Maskierte Zeichen bleiben sichtbar", html.includes("&lt;img") && html.includes("&amp;"));
}

{
  const html = reviewToHTML({
    gesamteindruck: "Gute Partie.",
    schluesselmomente: [{ zug: "12. Lxf7+", erklaerung: "Opfer." }],
    fehler: [{ zug: "18. Dd3?", was: "Dame hängt." }],
    lernpunkte: ["Achte auf hängende Figuren."]
  });
  check("Alle Abschnitte werden gerendert",
    html.includes("Schlüsselmomente") && html.includes("Fehler") && html.includes("Lernpunkte"));
  check("Zug und Erklärung erscheinen", html.includes("12. Lxf7+") && html.includes("Opfer.") && html.includes("Dame hängt."));
}

{
  const html = reviewToHTML({ gesamteindruck: "x", schluesselmomente: [], fehler: [], lernpunkte: [] });
  check("Leere Listen fehlen ganz", !html.includes("Schlüsselmomente") && !html.includes("Fehler") && !html.includes("Lernpunkte"));
}

// ---------- renderReviewInto (Zustände) ----------

{
  const dom = new JSDOM('<p id="status"></p><div id="body"></div>');
  const statusEl = dom.window.document.getElementById("status");
  const bodyEl = dom.window.document.getElementById("body");

  renderReviewInto(statusEl, bodyEl, { state: "loading" });
  check("Loading zeigt Hinweistext", statusEl.textContent.includes("KI-Trainer") && bodyEl.innerHTML === "");

  renderReviewInto(statusEl, bodyEl, {
    state: "done",
    review: { gesamteindruck: "Toll.", schluesselmomente: [], fehler: [], lernpunkte: ["Tipp"] }
  });
  check("Done rendert das Review", bodyEl.textContent.includes("Toll.") && bodyEl.textContent.includes("Tipp"));
  check("Done meldet den Abschluss", statusEl.textContent.includes("erstellt"));

  renderReviewInto(statusEl, bodyEl, { state: "error", message: "Das Review konnte nicht erstellt werden." });
  check("Error zeigt die Meldung", statusEl.textContent.includes("nicht erstellt") && bodyEl.innerHTML === "");

  renderReviewInto(statusEl, bodyEl, { state: "idle" });
  check("Idle zeigt den Ruhezustand", statusEl.textContent.includes("Noch kein Review"));
}

// ---------- Zusammenfassung ----------

console.log(`\n${pass} bestanden, ${fail} fehlgeschlagen`);
process.exit(fail > 0 ? 1 : 0);
