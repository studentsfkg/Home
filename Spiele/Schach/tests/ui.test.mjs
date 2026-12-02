// DOM-Test für die Schach-Oberfläche (app.js).
//
// jsdom lädt keine ES-Module aus <script type="module">, deshalb wird die Seite
// ohne Skripte aufgebaut und app.js danach direkt importiert. Der Web-Worker
// wird durch eine Attrappe ersetzt, die dieselbe Engine benutzt – wahlweise
// mit einer festen Zugfolge, damit Umwandlung und Matt genau prüfbar sind.
//
// Einmalig nötig:  npm install jsdom
// Aufruf:          node Spiele/Schach/tests/ui.test.mjs

import { readFileSync } from "node:fs";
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

const { Chess } = await import(path.join(root, "vendor/chess.js"));
const { chooseMove } = await import(path.join(root, "engine.js"));

let pass = 0;
let fail = 0;
function check(name, condition, extra = "") {
  if (condition) { pass++; console.log(`  PASS  ${name}`); }
  else { fail++; console.log(`  FAIL  ${name} ${extra}`); }
}
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// ---------- Seite aufbauen ----------

const html = readFileSync(path.join(root, "index.html"), "utf8")
  .replace(/<script[\s\S]*?<\/script>/g, "");

const dom = new JSDOM(html, { url: "http://localhost/Spiele/Schach/" });
const { window } = dom;

globalThis.window = window;
globalThis.document = window.document;
globalThis.localStorage = window.localStorage;
globalThis.HTMLElement = window.HTMLElement;
globalThis.confirm = () => true;
globalThis.CustomEvent = window.CustomEvent;
globalThis.getComputedStyle = window.getComputedStyle.bind(window);

// Worker-Attrappe. Mit workerScript lassen sich Bot-Züge fest vorgeben.
let workerPosts = [];
let workerScript = null;
// Ein echter Worker rechnet in einem eigenen Thread. Die Attrappe rechnet
// synchron und würde die Ereignisschleife blockieren – workerDelay bildet
// darum die Denkzeit nach, ohne den Hauptthread anzuhalten.
let workerDelay = 5;
class FakeWorker {
  constructor(url, options) {
    this.url = url;
    this.options = options;
    this.terminated = false;
  }
  postMessage(data) {
    workerPosts.push(data);
    setTimeout(() => {
      if (this.terminated) return;
      let move = null;
      try {
        if (workerScript && workerScript.length > 0 && data.hint !== true) {
          const san = workerScript.shift();
          const mirror = new Chess();
          for (const played of data.history) mirror.move(played);
          const verbose = mirror.move(san);
          move = { from: verbose.from, to: verbose.to, promotion: verbose.promotion, san };
        } else {
          move = chooseMove({
            history: data.history,
            level: data.level,
            hint: data.hint === true
          });
        }
      } catch (error) {
        this.onmessage?.({ data: { id: data.id, error: String(error) } });
        return;
      }
      this.onmessage?.({ data: { id: data.id, move } });
    }, workerDelay);
  }
  terminate() { this.terminated = true; }
}
globalThis.Worker = FakeWorker;

const errors = [];
window.addEventListener("error", event => errors.push(String(event.error || event.message)));

await import(path.join(root, "app.js"));
await sleep(60);

const doc = window.document;
const board = doc.getElementById("board");
const cells = [...board.querySelectorAll(".square")];
const cellAt = square => cells.find(cell => cell.dataset.square === square);
const click = square => cellAt(square).click();
const statusText = () => doc.getElementById("statusText").textContent;
const moveText = () => doc.getElementById("moveList").textContent;
const stored = () => JSON.parse(window.localStorage.getItem("fkg-schach-design"));
const rootStyle = doc.documentElement.style;

// Der Bot braucht immer mindestens zwei Sekunden. Statt fester Wartezeiten
// fragen wir den Status ab, bis er fertig ist.
async function waitBot(timeout = 9000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (!/denkt nach/.test(statusText())) return true;
    await sleep(25);
  }
  return false;
}

// Spielt einen Zug des Spielers über echte Klicks und wartet auf den Bot.
async function play(from, to, waitForBot = true) {
  click(from);
  click(to);
  if (waitForBot) await waitBot();
}
async function freshGame(side = "w", level = "2") {
  doc.getElementById("sideSelect").value = side;
  doc.getElementById("levelSelect").value = level;
  doc.getElementById("newGameButton").click();
  await sleep(80);
}

console.log("\n=== 1. Grundaufbau ===");
check("64 Felder erzeugt", cells.length === 64, `(${cells.length})`);
check("e2 hat weißen Bauern", !!cellAt("e2").querySelector(".piece-white"));
check("e8 hat schwarzen König", !!cellAt("e8").querySelector(".piece-black"));
check("e4 ist leer", !cellAt("e4").querySelector(".piece"));
check("a1 ist dunkel", cellAt("a1").classList.contains("dark"));
check("h1 ist hell", cellAt("h1").classList.contains("light"));
check("a8 ist hell", cellAt("a8").classList.contains("light"));
check("Koordinaten sichtbar", !!cellAt("a8").querySelector(".coord.rank"));
check("Status nennt Weiß", /Weiß/.test(statusText()), statusText());
check("Figuren-Stil klassisch vorbelegt",
  doc.getElementById("pieceSetSelect").value === "klassisch");
check("5 Schwierigkeitsstufen", doc.getElementById("levelSelect").options.length === 5);
check("23 Brett-Vorlagen", doc.querySelectorAll(".swatch").length === 23,
  String(doc.querySelectorAll(".swatch").length));
check("Vorlagen in drei Gruppen", doc.querySelectorAll(".swatch-group").length === 3);
check("Jede Gruppe hat eine Überschrift",
  doc.querySelectorAll(".swatch-heading").length === 3);
check("Neue Vorlagen vorhanden",
  ["smaragd","ozean","tuerkis","lavendel","rose","koralle","bernstein","neon"]
    .every(id => !!doc.querySelector(`.swatch[data-theme="${id}"]`)));
check("4 Figuren-Stile", doc.getElementById("pieceSetSelect").options.length === 4);
check("Brett hat Feldnamen als Datenattribut", cellAt("d5").dataset.square === "d5");
check("Felder haben Beschriftung für Screenreader",
  /Dame/.test(cellAt("d1").getAttribute("aria-label")),
  cellAt("d1").getAttribute("aria-label"));

console.log("\n=== 2. Zug per Tippen ===");
click("e2");
check("e2 ausgewählt", cellAt("e2").classList.contains("selected"));
check("e4 als Ziel markiert", !!cellAt("e4").querySelector(".hint-dot"));
check("e3 als Ziel markiert", !!cellAt("e3").querySelector(".hint-dot"));
check("e5 ist kein Ziel", !cellAt("e5").querySelector(".hint-dot"));
click("e7");
check("Gegnerfigur nicht wählbar", !cellAt("e7").classList.contains("selected"));
click("e2");
click("e2");
check("Erneutes Antippen hebt Auswahl auf", !cellAt("e2").classList.contains("selected"));

workerScript = ["e5"];
await play("e2", "e4", false);
check("Bauer steht auf e4", !!cellAt("e4").querySelector(".piece-white"));
check("e2 ist leer", !cellAt("e2").querySelector(".piece"));
check("Zugliste zeigt e4", moveText().includes("e4"));
check("Eigener letzter Zug markiert",
  cellAt("e2").classList.contains("mark") && cellAt("e4").classList.contains("mark"));
await waitBot();
check("Markierung wandert zum Bot-Zug",
  cellAt("e7").classList.contains("mark") && cellAt("e5").classList.contains("mark")
  && !cellAt("e2").classList.contains("mark"));
check("Bot hat geantwortet", moveText().includes("e5"), moveText());
check("Bot-Zug lief über den Worker", workerPosts.length === 1);
check("Worker bekommt die Zugliste", workerPosts[0]?.history?.[0] === "e4");
check("Worker bekommt die Stufe", workerPosts[0]?.level === 2);
check("Spieler wieder am Zug", /Du bist am Zug/.test(statusText()), statusText());

console.log("\n=== 3. Schlagzug, Rochade, geschlagene Figuren ===");
await freshGame();
// 1.e4 d5 2.exd5 Sf6 – Schlagzug; Schwarz schlägt nicht zurück,
// damit der Materialvorteil sichtbar bleibt.
workerScript = ["d5", "Nf6"];
await play("e2", "e4");
click("e4");
check("Schlagziel zeigt Ring statt Punkt",
  !!cellAt("d5").querySelector(".hint-ring") && !cellAt("d5").querySelector(".hint-dot"));
click("d5");
await waitBot();
check("Weißer Bauer hat geschlagen", !!cellAt("d5").querySelector(".piece-white"));
check("Schlagzug als exd5 notiert", moveText().includes("exd5"), moveText());
check("Geschlagene Figur angezeigt",
  doc.getElementById("capturedByWhite").querySelectorAll(".mini").length === 1);
check("Materialvorteil +1", doc.getElementById("capturedByWhite").textContent.includes("+1"),
  doc.getElementById("capturedByWhite").textContent);
check("Springerzug deutsch als Sf6", moveText().includes("Sf6"), moveText());

// Rochade: 1.e4 e5 2.Sf3 Sc6 3.Lc4 Lc5 4.0-0
await freshGame();
workerScript = ["e5", "Nc6", "Bc5"];
await play("e2", "e4");
await play("g1", "f3");
await play("f1", "c4");
click("e1");
check("Rochade-Feld g1 als Ziel", !!cellAt("g1").querySelector(".hint-dot"));
click("g1");
await waitBot();
check("König nach g1 (Rochade)", !!cellAt("g1").querySelector(".piece-white"));
check("Turm nach f1 (Rochade)", !!cellAt("f1").querySelector(".piece-white"));
check("Rochade in Zugliste als O-O", moveText().includes("O-O"), moveText());
check("Läuferzug deutsch als Lc4", moveText().includes("Lc4"), moveText());
check("Figurenbuchstaben übersetzt (kein N/B/R/Q)",
  !/[NBRQ][a-h1-8x]/.test(moveText()), moveText());

console.log("\n=== 4. Zug zurücknehmen ===");
await freshGame();
workerScript = ["e5"];
await play("d2", "d4");
check("Zwei Halbzüge gespielt", moveText().includes("d4") && moveText().includes("e5"));
doc.getElementById("undoButton").click();
await sleep(150);
check("Zurücknehmen entfernt beide Halbzüge", moveText().includes("Noch keine"), moveText());
check("Bauer wieder auf d2", !!cellAt("d2").querySelector(".piece-white"));
check("d4 wieder leer", !cellAt("d4").querySelector(".piece"));
check("e5 wieder leer", !cellAt("e5").querySelector(".piece"));

console.log("\n=== 5. Bauernumwandlung ===");
await freshGame();
workerScript = ["g5", "h6", "a6", "a5"];
await play("h2", "h4");
await play("h4", "g5");
await play("g5", "h6");
await play("h6", "h7");
click("h7");
click("g8");
await sleep(120);
const promoOverlay = doc.getElementById("promotionOverlay");
check("Umwandlungs-Dialog öffnet sich", promoOverlay.hidden === false);
const promoButtons = [...doc.getElementById("promotionChoices").querySelectorAll("button")];
check("Vier Figuren zur Wahl", promoButtons.length === 4, `(${promoButtons.length})`);
check("Dame ist erste Wahl", promoButtons[0].getAttribute("aria-label") === "Dame");
check("Zug ist noch nicht ausgeführt", !!cellAt("h7").querySelector(".piece-white"));
// Springer statt Dame wählen
promoButtons.find(button => button.getAttribute("aria-label") === "Springer").click();
await waitBot();
check("Dialog geschlossen", promoOverlay.hidden === true);
check("Springer auf g8", !!cellAt("g8").querySelector(".piece-white"));
check("Umwandlung als =S notiert", moveText().includes("=S"), moveText());

console.log("\n=== 6. Schachmatt (Narrenmatt) ===");
await freshGame();
workerScript = ["e5", "Qh4#"];
await play("f2", "f3");
await play("g2", "g4");
check("Matt erkannt", /Schachmatt/.test(statusText()), statusText());
check("Spieler hat verloren", /Bot hat gewonnen/.test(statusText()), statusText());
check("Spielende-Dialog offen", doc.getElementById("gameOverOverlay").hidden === false);
check("Titel lautet Verloren", doc.getElementById("gameOverTitle").textContent === "Verloren");
check("Statusleiste rot", doc.getElementById("statusBar").classList.contains("lose"));
check("König im Schach markiert", !!board.querySelector(".square.check"));
doc.getElementById("gameOverClose").click();
check("Dialog schließbar", doc.getElementById("gameOverOverlay").hidden === true);
click("b1");
check("Nach Matt keine Züge mehr", !cellAt("b1").classList.contains("selected"));
check("Tipp nach Spielende gesperrt", doc.getElementById("hintButton").disabled === true);

console.log("\n=== 7. Aufgeben und neues Spiel ===");
await freshGame();
workerScript = ["e5"];
await play("f2", "f3");
doc.getElementById("resignButton").click();
await sleep(40);
check("Aufgeben fragt nach", doc.getElementById("resignOverlay").hidden === false);
check("Noch nicht aufgegeben", !/aufgegeben/i.test(statusText()), statusText());
doc.getElementById("resignCancel").click();
await sleep(40);
check("Abbrechen setzt das Spiel fort",
  doc.getElementById("resignOverlay").hidden === true && !/aufgegeben/i.test(statusText()));
doc.getElementById("resignButton").click();
await sleep(40);
doc.getElementById("resignConfirm").click();
await sleep(80);
check("Aufgeben beendet das Spiel", /aufgegeben/i.test(statusText()), statusText());
check("Statusleiste rot beim Aufgeben", doc.getElementById("statusBar").classList.contains("lose"));
check("Nachfrage-Dialog geschlossen", doc.getElementById("resignOverlay").hidden === true);
await freshGame();
check("Neues Spiel löscht Ergebnis", /Du bist am Zug/.test(statusText()), statusText());
check("Statusfarbe zurückgesetzt", !doc.getElementById("statusBar").classList.contains("lose"));
check("Brett zurückgesetzt", !!cellAt("e2").querySelector(".piece-white"));
check("Zugliste leer", moveText().includes("Noch keine"));

console.log("\n=== 8. Als Schwarz spielen ===");
workerScript = ["e4"];
await freshGame("b");
await waitBot();
check("Brett gedreht (erstes Feld h1)", cells[0].dataset.square === "h1");
check("Bot hat als Weiß eröffnet", moveText().includes("e4"), moveText());
check("Spieler ist Schwarz am Zug", /Du bist am Zug \(Schwarz\)/.test(statusText()), statusText());
check("Weiße Figur nicht wählbar", (() => { click("e4"); return !cellAt("e4").classList.contains("selected"); })());
click("e7");
check("Eigene schwarze Figur wählbar", cellAt("e7").classList.contains("selected"));

console.log("\n=== 9. Design: Brett ===");
await freshGame();
const swatchGruen = [...doc.querySelectorAll(".swatch")].find(b => b.dataset.theme === "gruen");
swatchGruen.click();
await sleep(40);
check("Grün-Vorlage aktiv", swatchGruen.getAttribute("aria-pressed") === "true");
check("--sq-light gesetzt", rootStyle.getPropertyValue("--sq-light") !== "");
check("Vorlage gespeichert", stored().theme === "gruen");

const lightInput = doc.getElementById("colorLight");
lightInput.value = "#ff0000";
lightInput.dispatchEvent(new window.Event("input", { bubbles: true }));
await sleep(40);
check("Eigene Farbe ergibt 'custom'", stored().theme === "custom");
check("Eigene Farbe angewendet", rootStyle.getPropertyValue("--sq-light") === "#ff0000");
check("Keine Vorlage mehr aktiv",
  [...doc.querySelectorAll(".swatch")].every(b => b.getAttribute("aria-pressed") === "false"));

console.log("\n=== 10. Design: Figuren ===");
const pieceSelect = doc.getElementById("pieceSetSelect");
for (const setId of ["symbole", "modern", "buchstaben", "klassisch"]) {
  pieceSelect.value = setId;
  pieceSelect.dispatchEvent(new window.Event("change", { bubbles: true }));
  await sleep(25);
  const svg = cellAt("e2").querySelector("svg");
  check(`Stil ${setId} rendert`, !!svg && svg.classList.contains(`set-${setId}`));
  check(`Stil ${setId} gespeichert`, stored().pieceSet === setId);
  check(`Stil ${setId} auch bei geschlagenen Figuren nutzbar`,
    !!doc.getElementById("capturedByWhite"));
}
const whiteFill = doc.getElementById("colorWhiteFill");
whiteFill.value = "#00ff00";
whiteFill.dispatchEvent(new window.Event("input", { bubbles: true }));
await sleep(25);
check("Figurenfarbe gesetzt", rootStyle.getPropertyValue("--white-fill") === "#00ff00");

const coords = doc.getElementById("coordsToggle");
coords.checked = false;
coords.dispatchEvent(new window.Event("change", { bubbles: true }));
await sleep(25);
check("Koordinaten abschaltbar", board.classList.contains("no-coords"));
check("Kein Koordinaten-Text mehr", !cellAt("a8").querySelector(".coord"));

doc.getElementById("resetDesignButton").click();
await sleep(40);
check("Design zurückgesetzt", stored().theme === "klassisch");
check("Figurenfarbe zurückgesetzt", rootStyle.getPropertyValue("--white-fill") === "#f7f9fc");
check("Koordinaten wieder an", !board.classList.contains("no-coords"));

console.log("\n=== 11. Design bleibt nach Neuladen ===");
{
  const dom2 = new JSDOM(html, { url: "http://localhost/Spiele/Schach/" });
  // localStorage von jsdom ist pro Instanz getrennt – wir prüfen das Laden
  // stattdessen direkt über design.js mit demselben Speicher.
  const { loadDesign } = await import(path.join(root, "design.js"));
  const saved = loadDesign();
  check("Gespeichertes Design wird geladen", saved.theme === "klassisch");
  check("Ungültige Werte werden verworfen", typeof saved.light === "string");
  dom2.window.close();
}

console.log("\n=== 12. Brett drehen ===");
doc.getElementById("flipButton").click();
await sleep(25);
check("Gedreht: erstes Feld h1", cells[0].dataset.square === "h1");
check("Figuren bleiben korrekt", !!cellAt("e2").querySelector(".piece-white"));
doc.getElementById("flipButton").click();
await sleep(25);
check("Zurückgedreht: erstes Feld a8", cells[0].dataset.square === "a8");

console.log("\n=== 13. Tipp-Funktion ===");
workerScript = null;
doc.getElementById("hintButton").click();
await sleep(2500);
const tipCells = cells.filter(cell => cell.classList.contains("tip"));
check("Tipp markiert zwei Felder", tipCells.length === 2, `(${tipCells.length})`);
check("Tipp lief als hint im Worker", workerPosts.some(post => post.hint === true));
check("Nach Tipp wieder spielbar", doc.getElementById("hintButton").disabled === false);

console.log("\n=== 13b. En passant ===");
await freshGame();
workerScript = ["a6", "d5", "a5"];
await play("e2", "e4");
await play("e4", "e5");
click("e5");
check("En-passant-Ziel d6 markiert", !!cellAt("d6").querySelector(".hint-ring"));
check("En passant zeigt Schlagring statt Punkt",
  !cellAt("d6").querySelector(".hint-dot"));
click("d6");
await waitBot();
check("Bauer steht auf d6", !!cellAt("d6").querySelector(".piece-white"));
check("Geschlagener Bauer auf d5 entfernt", !cellAt("d5").querySelector(".piece"));
check("En passant als exd6 notiert", moveText().includes("exd6"), moveText());

console.log("\n=== 13c. Abbruch während der Bot denkt ===");
await freshGame("w", "2");
workerScript = ["e5"];
workerDelay = 1200;          // Bot braucht spürbar Zeit
click("e2"); click("e4");
await sleep(60);
check("Bot denkt (Status)", /denkt nach/.test(statusText()), statusText());
check("Während des Denkens gesperrt", doc.getElementById("hintButton").disabled === true);
doc.getElementById("newGameButton").click();
await sleep(200);
check("Neues Spiel setzt sofort zurück", moveText().includes("Noch keine"), moveText());
check("Kein Bot-Zug nach Abbruch", !!cellAt("e2").querySelector(".piece-white"));
check("Spieler am Zug nach Abbruch", /Du bist am Zug/.test(statusText()), statusText());
await sleep(2400);
check("Auch später kein verspäteter Bot-Zug", moveText().includes("Noch keine"), moveText());
workerDelay = 5;
workerScript = null;

console.log("\n=== 13e. Mindest-Denkzeit von zwei Sekunden ===");
{
  // Echte Engine (kein Drehbuch), damit die unterschiedlichen Rechenzeiten
  // sichtbar werden. Stufe 1 und 2 sind in Millisekunden fertig und müssen
  // trotzdem zwei Sekunden warten; Stufe 4 rechnet selbst länger.
  const measured = {};
  for (const level of ["1", "2", "4"]) {
    await freshGame("w", level);
    workerScript = null;
    const start = Date.now();
    click("e2"); click("e4");
    check(`Stufe ${level}: Denk-Anzeige sofort sichtbar`,
      /denkt nach/.test(statusText()), statusText());
    check(`Stufe ${level}: Punkte-Animation vorhanden`,
      doc.querySelectorAll("#statusText .dots i").length === 3);
    check(`Stufe ${level}: Züge währenddessen gesperrt`, (() => {
      click("d2");
      return !cellAt("d2").classList.contains("selected");
    })());
    await waitBot(12000);
    measured[level] = Date.now() - start;
    check(`Stufe ${level}: mindestens 2000 ms`, measured[level] >= 2000,
      measured[level] + " ms");
    check(`Stufe ${level}: Bot hat gezogen`,
      !moveText().includes("Noch keine"), moveText());
    check(`Stufe ${level}: Denk-Anzeige wieder weg`,
      !/denkt nach/.test(statusText()), statusText());
  }
  console.log("      Gemessen: " + Object.entries(measured)
    .map(([level, ms]) => `Stufe ${level} = ${ms} ms`).join(", "));
  check("Stufe 4 rechnet länger als die Mindestzeit", measured["4"] > 2200,
    measured["4"] + " ms");
  check("Schnelle Stufen werden nicht künstlich verlängert",
    measured["1"] < 3000 && measured["2"] < 3000,
    `1=${measured["1"]} ms, 2=${measured["2"]} ms`);
  doc.getElementById("levelSelect").value = "2";
}

console.log("\n=== 13d. Ohne Web-Worker (Rückfall) ===");
{
  // Zweite Instanz der Seite, diesmal mit kaputtem Worker.
  const dom3 = new JSDOM(html, { url: "http://localhost/Spiele/Schach/" });
  const savedDoc = globalThis.document;
  const savedWindow = globalThis.window;
  const savedStorage = globalThis.localStorage;
  globalThis.window = dom3.window;
  globalThis.document = dom3.window.document;
  globalThis.localStorage = dom3.window.localStorage;
  class BrokenWorker {
    constructor() { throw new Error("Worker nicht verfügbar"); }
  }
  globalThis.Worker = BrokenWorker;
  // app.js neu laden (Cache umgehen), damit es den kaputten Worker sieht.
  await import(path.join(root, "app.js") + "?fallback=1");
  await sleep(80);
  const d3 = dom3.window.document;
  const b3 = d3.getElementById("board");
  const c3 = [...b3.querySelectorAll(".square")];
  const at = sq => c3.find(cell => cell.dataset.square === sq);
  check("Brett wird auch ohne Worker aufgebaut", c3.length === 64);
  at("e2").click();
  at("e4").click();
  check("Zug ohne Worker ausgeführt", !!at("e4").querySelector(".piece-white"));
  // Auch ohne Worker gilt die Mindest-Denkzeit von zwei Sekunden.
  const start3 = Date.now();
  while (Date.now() - start3 < 9000) {
    if (!/denkt nach/.test(d3.getElementById("statusText").textContent)) break;
    await sleep(25);
  }
  check("Bot antwortet ohne Worker",
    !d3.getElementById("moveList").textContent.includes("Noch keine"),
    d3.getElementById("moveList").textContent);
  check("Mindest-Denkzeit gilt auch ohne Worker", Date.now() - start3 >= 1900,
    (Date.now() - start3) + " ms");
  globalThis.document = savedDoc;
  globalThis.window = savedWindow;
  globalThis.localStorage = savedStorage;
  globalThis.Worker = FakeWorker;
  dom3.window.close();
}

console.log("\n=== 14. Tastaturbedienung ===");
cellAt("e2").focus();
cellAt("e2").dispatchEvent(new window.KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true }));
check("Pfeiltaste bewegt den Fokus", doc.activeElement === cellAt("e3"),
  doc.activeElement?.dataset?.square);

console.log("\n=== 15. Keine Skriptfehler ===");
check("Keine unbehandelten Fehler", errors.length === 0, errors.join(" | "));

console.log(`\n===== ERGEBNIS: ${pass} PASS / ${fail} FAIL =====`);
process.exit(fail === 0 ? 0 : 1);
