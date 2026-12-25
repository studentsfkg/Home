// Audit-UI-Tests (Sicherheits-Fixes, Dez. 2026):
//  1. Frame-Buster auf allen HTML-Seiten (Clickjacking-Schutz).
//  2. Fehlermeldungen werden per textContent gerendert (kein DOM-XSS).
//  3. Doppel-Wahl: „Du hast bereits abgestimmt." des Servers wird übernommen.
//
// jsdom lädt keine ES-Module aus https://esm.sh – deshalb werden die
// Importe durch Stubs ersetzt und die Module als temporäre Dateien geladen.
// Einmalig nötig:  npm install jsdom
// Aufruf:          node tests/audit-ui.test.mjs

import { readFileSync, writeFileSync, readdirSync, statSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import os from "node:os";
import { createRequire } from "node:module";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const require = createRequire(import.meta.url);

let JSDOM;
try {
  ({ JSDOM } = require("jsdom"));
} catch {
  console.error("jsdom fehlt. Bitte einmalig: npm install jsdom");
  process.exit(1);
}

let pass = 0;
let fail = 0;
function check(name, condition, extra = "") {
  if (condition) { pass++; console.log(`  PASS  ${name}`); }
  else { fail++; console.log(`  FAIL  ${name} ${extra}`); }
}
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const tick = () => sleep(5);

const FRAMEGUARD = "if(top!==self)";

// ---------------------------------------------------------------- HTML-Liste
function htmlFiles(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) {
      if (name === "node_modules" || name === ".git") continue;
      htmlFiles(p, out);
    } else if (name.endsWith(".html")) {
      out.push(p);
    }
  }
  return out;
}

// ============================================================ 1. Frame-Buster
console.log("\nFrame-Buster (Clickjacking-Schutz):");
const files = htmlFiles(root);
check("es gibt HTML-Seiten zum Prüfen", files.length >= 30, `(${files.length})`);
let missing = [];
let duplicates = [];
let afterHead = [];
let unparsable = [];
for (const f of files) {
  const src = readFileSync(f, "utf8");
  const rel = path.relative(root, f);
  const count = src.split(FRAMEGUARD).length - 1;
  if (count === 0) missing.push(rel);
  if (count > 1) duplicates.push(rel);
  const idx = src.toLowerCase().indexOf("</head>");
  const gIdx = src.indexOf(FRAMEGUARD);
  if (count === 1 && (idx === -1 || gIdx > idx)) afterHead.push(rel);
  try {
    new JSDOM(src);
  } catch {
    unparsable.push(rel);
  }
}
check("alle Seiten enthalten den Frame-Buster", missing.length === 0, missing.join(", "));
check("keine Seite enthält ihn doppelt", duplicates.length === 0, duplicates.join(", "));
check("überall vor </head> (vor dem Body sichtbar)", afterHead.length === 0, afterHead.join(", "));
check("alle Seiten bleiben parsebar", unparsable.length === 0, unparsable.join(", "));
check("Service-Worker ist auf v92 gebumpt", readFileSync(path.join(root, "sw.js"), "utf8").includes("fkg-students-v92"));

// ------------------------------------------------------------- Stub-Werkzeug
function sbStub() {
  const calls = { select: [], insert: [], rpc: [] };
  const state = { selectResults: [], rpcResults: [] };
  const sb = {
    calls,
    state,
    from(table) {
      const makeChain = (a, ops) => ({
        eq(...args) { return makeChain(a, ops.concat([["eq", args]])); },
        order(...args) { return makeChain(a, ops.concat([["order", args]])); },
        then(res, rej) {
          calls.select.push({ table, a, o: ops });
          const result = state.selectResults.length
            ? state.selectResults.shift()
            : Promise.resolve({ data: [], error: null });
          return Promise.resolve(result).then(res, rej);
        },
      });
      return {
        select(...a) {
          return makeChain(a, []);
        },
        insert(row) {
          calls.insert.push({ table, row });
          return Promise.resolve({ error: null });
        },
        update() { return { eq: () => Promise.resolve({ error: null }) }; },
        delete() { return { eq: () => Promise.resolve({ error: null }) }; },
      };
    },
    rpc(name, args) {
      calls.rpc.push({ name, args });
      return state.rpcResults.length
        ? state.rpcResults.shift()
        : Promise.resolve({ error: null });
    },
    auth: {
      getUser: () => Promise.resolve({ data: { user: state.user ?? null } }),
      signInWithPassword: () =>
        Promise.resolve({ data: { user: null }, error: { message: "Test" } }),
      signOut: () => Promise.resolve({}),
    },
  };
  return sb;
}

let tmpCount = 0;
function transformedModule(source, sb) {
  const code = source.replace(
    /import\s*\{\s*createClient\s*\}\s*from\s*"https:\/\/esm\.sh\/@supabase\/supabase-js@2"\s*;/,
    'const createClient = () => globalThis.__sb;',
  );
  if (code === source) throw new Error("Import-Zeile nicht gefunden – Stub fehlgeschlagen.");
  const file = path.join(os.tmpdir(), `audit-ui-${process.pid}-${tmpCount++}.mjs`);
  writeFileSync(file, code);
  return file;
}

function buildDom(relativeHtml, sb, url) {
  const html = readFileSync(path.join(root, relativeHtml), "utf8")
    .replace(/<script[\s\S]*?<\/script>/g, "");
  const dom = new JSDOM(html, { url });
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  Object.defineProperty(globalThis, "localStorage", {
    value: dom.window.localStorage,
    configurable: true,
  });
  globalThis.HTMLElement = dom.window.HTMLElement;
  globalThis.CustomEvent = dom.window.CustomEvent;
  globalThis.__sb = sb;
  return dom;
}

const XSS = '<img src=x onerror="alert(1)">';
const XSS_SVG = "<svg onload=alert(1)>";

// ==================================================== 2/3. Umfragen (app.js)
console.log("\nUmfragen – Fehlerwege und Doppel-Wahl:");
{
  // Zyklus 1: Ladefehler mit bösartiger Meldung → kein DOM-XSS.
  const sb = sbStub();
  sb.state.selectResults.push(Promise.resolve({ data: null, error: { message: XSS } }));
  const dom = buildDom("Umfragen/index.html", sb, "https://fkgstudents.dpdns.org/Umfragen/");
  await import(pathToFileURL(transformedModule(
    readFileSync(path.join(root, "Umfragen/app.js"), "utf8"), sb)).href);
  await tick();
  const box = dom.window.document.getElementById("pollsContainer");
  check("Ladefehler: kein <img> im DOM", box.querySelector("img") === null);
  check("Ladefehler: roher Text bleibt Text", box.textContent.includes("<img src=x"));
  check("Ladefehler: Klartext-Präfix gesetzt", box.textContent.includes("Fehler beim Laden:"));
}

{
  // Zyklus 2: Server meldet „bereits abgestimmt" → Stimme wird übernommen.
  const sb = sbStub();
  const poll = { id: "poll-1", question: "Frage?", option_a: "A", option_b: "B", votes_a: 1, votes_b: 2 };
  sb.state.selectResults.push(Promise.resolve({ data: [poll], error: null }));
  const dom = buildDom("Umfragen/index.html", sb, "https://fkgstudents.dpdns.org/Umfragen/");
  await import(pathToFileURL(transformedModule(
    readFileSync(path.join(root, "Umfragen/app.js"), "utf8"), sb)).href);
  await tick();
  const btn = dom.window.document.querySelector(".opt-btn");
  check("Umfrage wird gerendert", !!btn);
  sb.state.rpcResults.push(Promise.resolve({ error: { message: "Du hast bereits abgestimmt." } }));
  btn.click();
  await tick();
  const voted = JSON.parse(dom.window.localStorage.getItem("fkg_pausen_polls_voted_v1") || "{}");
  check("Doppel-Wahl: lokal als gewählt markiert", voted["poll-1"] === "a", JSON.stringify(voted));
  check("Doppel-Wahl: Neuladen der Umfragen", sb.calls.select.length >= 2);
  check("Doppel-Wahl: rpc mit korrekten Parametern",
    sb.calls.rpc[0]?.name === "vote_pausen_poll" &&
    sb.calls.rpc[0]?.args?.poll_id === "poll-1" &&
    sb.calls.rpc[0]?.args?.choice === "a");
}

{
  // Zyklus 3: echter Fehler → Button bleibt nutzbar, Stimme nicht markiert.
  const sb = sbStub();
  const poll = { id: "poll-2", question: "Frage?", option_a: "A", option_b: "B", votes_a: 0, votes_b: 0 };
  sb.state.selectResults.push(Promise.resolve({ data: [poll], error: null }));
  const dom = buildDom("Umfragen/index.html", sb, "https://fkgstudents.dpdns.org/Umfragen/");
  await import(pathToFileURL(transformedModule(
    readFileSync(path.join(root, "Umfragen/app.js"), "utf8"), sb)).href);
  await tick();
  const btn = dom.window.document.querySelector(".opt-btn");
  sb.state.rpcResults.push(Promise.resolve({ error: { message: XSS } }));
  btn.click();
  await tick();
  check("Netzfehler: Button wird wieder aktiv", btn.disabled === false);
  const msg = dom.window.document.getElementById("pollMsg");
  check("Netzfehler: Klartext-Meldung", msg.textContent.includes("nicht gezählt werden"));
  check("Netzfehler: Fehlerfarbe gesetzt", msg.style.color === "rgb(248, 113, 113)" || msg.style.color === "#f87171");
  const voted = JSON.parse(dom.window.localStorage.getItem("fkg_pausen_polls_voted_v1") || "{}");
  check("Netzfehler: keine Gewähl-Markierung", voted["poll-2"] === undefined);
  check("Netzfehler: rohe Meldung nicht ins DOM", msg.querySelector("img") === null && !msg.innerHTML.includes("<img"));
}

{
  // Zyklus 4: Erfolg → markiert.
  const sb = sbStub();
  const poll = { id: "poll-3", question: "Frage?", option_a: "A", option_b: "B", votes_a: 0, votes_b: 0 };
  sb.state.selectResults.push(Promise.resolve({ data: [poll], error: null }));
  const dom = buildDom("Umfragen/index.html", sb, "https://fkgstudents.dpdns.org/Umfragen/");
  await import(pathToFileURL(transformedModule(
    readFileSync(path.join(root, "Umfragen/app.js"), "utf8"), sb)).href);
  await tick();
  dom.window.document.querySelectorAll(".opt-btn")[1].click();
  await tick();
  const voted = JSON.parse(dom.window.localStorage.getItem("fkg_pausen_polls_voted_v1") || "{}");
  check("Erfolg: Wahl 'b' gespeichert", voted["poll-3"] === "b");
}

{
  // Zyklus 5: bösartige Frage/Optionen bleiben Text.
  const sb = sbStub();
  const poll = { id: "poll-4", question: XSS_SVG, option_a: XSS, option_b: "B", votes_a: 0, votes_b: 0 };
  sb.state.selectResults.push(Promise.resolve({ data: [poll], error: null }));
  const dom = buildDom("Umfragen/index.html", sb, "https://fkgstudents.dpdns.org/Umfragen/");
  await import(pathToFileURL(transformedModule(
    readFileSync(path.join(root, "Umfragen/app.js"), "utf8"), sb)).href);
  await tick();
  const box = dom.window.document.getElementById("pollsContainer");
  check("Fremde Frage: kein <svg>/<img> im DOM",
    box.querySelector("svg") === null && box.querySelector("img") === null);
  check("Fremde Frage: roh als Text sichtbar", box.textContent.includes("<svg onload"));
}

// ======================================================== Upcoming (inline)
console.log("\nUpcoming – Fehlerweg und Rendering:");
{
  // Zyklus 1: Ladefehler mit bösartiger Meldung (als Admin, damit die Liste lädt).
  // Reihenfolge der Abrufe: erst öffentliche Ideenliste, dann Admin-Liste.
  const sb = sbStub();
  sb.state.user = { email: "paul.schumacher.2011@gmail.com" };
  sb.state.selectResults.push(Promise.resolve({ data: null, error: { message: XSS } }));
  sb.state.selectResults.push(Promise.resolve({ data: null, error: { message: XSS } }));
  const dom = buildDom("Upcoming/index.html", sb, "https://fkgstudents.dpdns.org/Upcoming/");
  dom.window.eval(readFileSync(path.join(root, "Upcoming/ideas.js"), "utf8"));
  const html = readFileSync(path.join(root, "Upcoming/index.html"), "utf8");
  const m = html.match(/<script type="module">([\s\S]*?)<\/script>/);
  check("Upcoming: Modul-Skript gefunden", !!m);
  await import(pathToFileURL(transformedModule(m[1], sb)).href);
  await tick();
  const list = dom.window.document.getElementById("suggList");
  check("Ladefehler: kein <img> im DOM", list.querySelector("img") === null);
  check("Ladefehler: roher Text bleibt Text", list.textContent.includes("<img src=x"));
  const ideas = dom.window.document.getElementById("ideaList");
  check("Ideen-Ladefehler: kein <img> im DOM", ideas.querySelector("img") === null);
  check("Ideen-Ladefehler: roher Text bleibt Text", ideas.textContent.includes("<img src=x"));
}

{
  // Zyklus 2: bösartige Vorschlagstitel bleiben Text (als Admin) – in beiden Listen.
  const sb = sbStub();
  sb.state.user = { email: "paul.schumacher.2011@gmail.com" };
  sb.state.selectResults.push(Promise.resolve({
    data: [{ id: "i1", title: XSS_SVG, details: XSS, votes_count: 3, created_at: "2026-12-01T10:00:00Z" }],
    error: null,
  }));
  sb.state.selectResults.push(Promise.resolve({
    data: [{ id: "s1", title: XSS_SVG, details: XSS, created_at: "2026-12-01T10:00:00Z", status: "new" }],
    error: null,
  }));
  const dom = buildDom("Upcoming/index.html", sb, "https://fkgstudents.dpdns.org/Upcoming/");
  dom.window.eval(readFileSync(path.join(root, "Upcoming/ideas.js"), "utf8"));
  const html = readFileSync(path.join(root, "Upcoming/index.html"), "utf8");
  const m = html.match(/<script type="module">([\s\S]*?)<\/script>/);
  await import(pathToFileURL(transformedModule(m[1], sb)).href);
  await tick();
  const list = dom.window.document.getElementById("suggList");
  check("Vorschlag: kein <svg>/<img> im DOM",
    list.querySelector("svg") === null && list.querySelector("img") === null);
  check("Vorschlag: roh als Text sichtbar", list.textContent.includes("<svg onload"));
  const ideas = dom.window.document.getElementById("ideaList");
  check("Idee: kein <svg>/<img> im DOM",
    ideas.querySelector("svg") === null && ideas.querySelector("img") === null);
  check("Idee: roh als Text sichtbar", ideas.textContent.includes("<svg onload"));
}

// ------------------------------------------------------------------ Summe
console.log(`\n${pass} bestanden, ${fail} fehlgeschlagen`);
if (fail > 0) process.exit(1);
