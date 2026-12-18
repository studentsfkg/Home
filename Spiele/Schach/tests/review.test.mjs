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

const { reviewButtonVisible, requestReview, requestLocalReview, reviewClientId, reviewToHTML, renderReviewInto, formatVorteil, reviewChart } =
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
check("Sichtbar im Bot-Modus nach Partieende",
  reviewButtonVisible({ mode: "bot", finished: "x", hasSession: false }) === true);
check("Sichtbar im lokalen Modus nach Partieende",
  reviewButtonVisible({ mode: "local", finished: "x", hasSession: false }) === true);
check("Unsichtbar im Bot-Modus bei laufender Partie",
  reviewButtonVisible({ mode: "bot", finished: false, hasSession: true }) === false);
check("Unsichtbar ohne Sitzung (online)",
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

// ---------- requestLocalReview (Bot / zu zweit) ----------

{
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    return {
      ok: true,
      json: async () => ({ review: { gesamteindruck: "Bot-Partie." }, model: "gemini-3.6-flash" })
    };
  };
  const data = await requestLocalReview(
    ["e4", "e5", "Nf3"], "white", "checkmate", "abc123", fetchImpl);
  check("Lokale Antwort wird zurückgeliefert", data.review.gesamteindruck === "Bot-Partie.");
  check("Lokal nutzt dieselbe chess-review-Function",
    calls[0].url.endsWith("/functions/v1/chess-review"));
  const payload = JSON.parse(calls[0].options.body);
  check("Lokal sendet kind local + Züge + Ergebnis",
    payload.kind === "local" && payload.moves.length === 3 &&
    payload.result === "white" && payload.reason === "checkmate");
  check("Lokal sendet die Browser-Kennung", payload.client === "abc123");
  check("Lokal sendet keinen Spielcode", !("code" in payload) && !("token" in payload));
}

{
  const fetchImpl = async () => ({
    ok: false,
    status: 429,
    json: async () => ({ error: "Heute sind schon viele KI-Analysen gelaufen – bitte morgen noch einmal versuchen." })
  });
  try {
    await requestLocalReview(["e4"], "draw", "stalemate", "x", fetchImpl);
    check("Lokaler Serverfehler wirft einen Fehler", false);
  } catch (error) {
    check("Lokaler Serverfehler wirft einen Fehler", error.status === 429 && error.message.includes("morgen"));
  }
}

// ---------- reviewClientId ----------

{
  const store = (() => {
    const map = new Map();
    return { getItem: k => map.get(k) ?? null, setItem: (k, v) => map.set(k, v) };
  })();
  const first = reviewClientId(store);
  const second = reviewClientId(store);
  check("Browser-Kennung ist stabil gespeichert", first === second && first.length >= 8);
  check("Browser-Kennung ist keine E-Mail/kein Name", /^[0-9a-f]+$/.test(first));
}

// ---------- Zug-für-Zug-Analyse ----------

{
  const review = {
    gesamteindruck: "Knappe Partie.",
    zuege: [
      { zug: "e4", vorteil: 0.3, symbol: "!", kurz: "Solider Start" },
      { zug: "e5", vorteil: -0.4, symbol: "?!", kurz: "<img src=x onerror=alert(1)>" },
      { zug: "Nf3", vorteil: 99, symbol: "??", kurz: "" }
    ],
    schluesselmomente: [], fehler: [], lernpunkte: []
  };
  const html = reviewToHTML(review);

  check("Zug für Zug wird angezeigt", html.includes("Zug für Zug") && html.includes("review-moves"));
  check("Nummerierung weiß/schwarz", html.includes("1. e4") && html.includes("1... e5") && html.includes("2. Nf3"));
  check("Symbolklasse kommt aus der Whitelist",
    html.includes("review-symbol--good") && html.includes("review-symbol--blunder"));
  check("Vorteilswerte werden formatiert", html.includes("+0.3") && html.includes("-0.4") && html.includes("+M"));
  check("Kurzkommentar wird maskiert", !html.includes("<img") && html.includes("&lt;img"));
  check("Vorteilsbalken ist begrenzt", /width:50\.0%/.test(html) && !/width:5[1-9]/.test(html));
  check("Negativer Vorteil färbt den Balken", html.includes("review-evalbar--neg"));
  check("Verlaufsdiagramm ist vorhanden", html.includes("review-chart") && html.includes("polyline"));
  check("Diagramm enthält nur Zahlenpunkte", /points="[\d.,\s]+"/.test(html));
  check("Symbol-Beschriftung ist verständlich",
    html.includes('title="Gut"') && html.includes('title="Schwachsinn"'));
  check("Reihenfolge bleibt erhalten",
    html.indexOf("1. e4") < html.indexOf("1... e5") && html.indexOf("1... e5") < html.indexOf("2. Nf3"));
}

{
  const html = reviewToHTML({ gesamteindruck: "Nur Text.", schluesselmomente: [], fehler: [], lernpunkte: [] });
  check("Ohne zuege bleibt alles wie früher", !html.includes("Zug für Zug") && !html.includes("review-chart"));
}
{
  const html = reviewToHTML({ zuege: "sowas" });
  check("Falscher Typ für zuege stürzt nicht ab", !html.includes("Zug für Zug"));
}
{
  const html = reviewToHTML({ zuege: [{ zug: "e4", vorteil: 1, symbol: "!", kurz: "" }] });
  check("Ein Zug zeigt die Liste, aber kein Diagramm", html.includes("review-moves") && !html.includes("polyline"));
}

check("formatVorteil: positiv mit Plus", formatVorteil(1.2) === "+1.2");
check("formatVorteil: negativ ohne Plus", formatVorteil(-0.4) === "-0.4");
check("formatVorteil: Matt", formatVorteil(99) === "+M" && formatVorteil(-99) === "-M");
check("formatVorteil: ohne Zahl ein Strich", formatVorteil(null) === "–" && formatVorteil("viel") === "–");
check("reviewChart: zu wenig Züge ohne Diagramm", reviewChart([{ vorteil: 1 }]) === "");

// ---------- Zusammenfassung ----------

console.log(`\n${pass} bestanden, ${fail} fehlgeschlagen`);
process.exit(fail > 0 ? 1 : 0);
