// QR-Code-Tests (12/2026): eigener QR-Generator für „Stundenplan teilen".
// 1) Exakter Matrix-Vergleich gegen die Referenzbibliothek `qrcode` (dev) bei
//    gleicher Kodierung (Byte-Modus, Fehlerkorrektur L) – alle Versionen 1–40.
// 2) Unabhängige Rückdekodierung mit `jsqr`: Was mein Generator zeichnet, muss
//    ein echter Scanner-Decoder wieder als derselbe Text lesen.
// 3) Integration auf der echten Stundenplan-Seite (jsdom).
// Aufruf: node tests/qr.test.mjs   (benötigt: npm install jsdom qrcode jsqr)

import { JSDOM } from "jsdom";
import { readFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import { createRequire } from "module";

const require = createRequire(import.meta.url);
const QRCode = require("qrcode");
const jsQR = require("jsqr");

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
let pass = 0, fail = 0;
const fails = [];
function check(name, ok, detail = "") {
  if (ok) pass++; else { fail++; fails.push(name + (detail ? " → " + detail : "")); }
}

// qr.js laden (stellt window.FkgQr bereit)
const qrSrc = readFileSync(join(root, "Stundenplan/qr.js"), "utf8");
global.window = {};
eval(qrSrc);
const FkgQr = global.window.FkgQr;
check("qr.js stellt FkgQr.qrMatrix/qrSvg bereit", typeof FkgQr.qrMatrix === "function" && typeof FkgQr.qrSvg === "function");

// ---- 1) Orakel: jede Matrix modulgleich zur Referenzbibliothek ----
const versionen = new Set();
function oracleGleich(text, label) {
  let ref = null, refFehler = null;
  try { ref = QRCode.create([{ data: text, mode: "byte" }], { errorCorrectionLevel: "low" }); }
  catch (e) { refFehler = e.message; }
  const mine = FkgQr.qrMatrix(text);
  if (refFehler) {
    // Referenz: zu groß → unser Generator muss ebenfalls sauber null liefern
    check("Orakel " + label + " (beide zu gross)", /too big/i.test(refFehler) && mine === null, refFehler);
    return;
  }
  versionen.add(ref.version);
  if (!mine || mine.length !== ref.modules.size) {
    check("Orakel " + label, false, "Größe " + (mine && mine.length) + " statt " + ref.modules.size + " (v" + ref.version + ")");
    return;
  }
  for (let r = 0; r < ref.modules.size; r++) {
    for (let c = 0; c < ref.modules.size; c++) {
      if (mine[r][c] !== !!ref.modules.data[r * ref.modules.size + c]) {
        check("Orakel " + label, false, "Modul (" + r + "," + c + ") weicht ab (v" + ref.version + ")");
        return;
      }
    }
  }
  check("Orakel " + label, true);
}

// Längen-Schar: trifft jede Version 1–40 mehrfach
const alphabet = "abcXYZ012äöüß:-_/#?%&=+-.,;()";
let ai = 0;
for (let len = 1; len <= 3000; len += 37) {
  let s = "";
  for (let j = 0; j < len; j++) s += alphabet[(ai + j) % alphabet.length];
  ai++;
  oracleGleich(s, "Länge " + len);
}
// Gezielt jede einzelne Version 1–40 treffen: ein Durchlauf, pro Symbolgröße die
// erste passende Länge nehmen und gegen das Orakel prüfen
const ersteJeGroesse = new Map();
for (let len = 1; len <= 3000 && ersteJeGroesse.size < 40; len++) {
  const m = FkgQr.qrMatrix("a".repeat(len));
  if (m && !ersteJeGroesse.has(m.length)) ersteJeGroesse.set(m.length, len);
}
for (const [size, len] of [...ersteJeGroesse.entries()].sort((a, b) => a[0] - b[0])) {
  oracleGleich("a".repeat(len), "gezielt Version " + ((size - 17) / 4) + " (len " + len + ")");
}
oracleGleich("https://fkgstudents.dpdns.org/Stundenplan/#plan=%7B%221-1%22%3A%22Mathe%22%7D", "Mini-Share-URL");
oracleGleich("https://fkgstudents.dpdns.org/Stundenplan/#plan=" + encodeURIComponent(JSON.stringify(Object.fromEntries(Array.from({ length: 35 }, (_, i) => [(i % 5 + 1) + "-" + (Math.floor(i / 5) + 1), ["Mathe", "Deutsch", "Englisch", "Biologie", "Geschichte", "Sport", "Kunst", "Musik", "Chemie"][i % 9]])))), "voller Share-Plan");
oracleGleich("äöüß ÄÖÜ – Stundenplan für die 7b", "Umlaute");
oracleGleich("Mathe", "Kurztext");
let seed = 7;
const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
for (let i = 0; i < 40; i++) {
  const len = Math.floor(rnd() * 1800) + 1;
  let s = "";
  for (let j = 0; j < len; j++) s += alphabet[Math.floor(rnd() * alphabet.length)];
  oracleGleich(s, "Zufall #" + (i + 1) + " (len " + len + ")");
}
check("Orakel deckt alle Versionen 1–40 ab", versionen.size === 40, "nur " + versionen.size + " Versionen");
check("Leerer Text liefert gültige 21×21-Matrix", (FkgQr.qrMatrix("") || []).length === 21);
check("Zu langer Text liefert null statt Absturz", FkgQr.qrMatrix("x".repeat(3000)) === null);

// ---- 2) jsqr liest unsere Matrizen exakt zurück ----
function dekodiere(text, label) {
  const m = FkgQr.qrMatrix(text);
  if (!m) { check("jsqr " + label, false, "keine Matrix"); return; }
  const margin = 4, scale = 4;
  const size = (m.length + margin * 2) * scale;
  const rgba = new Uint8ClampedArray(size * size * 4).fill(255);
  for (let r = 0; r < m.length; r++) for (let c = 0; c < m.length; c++) {
    if (!m[r][c]) continue;
    for (let dy = 0; dy < scale; dy++) for (let dx = 0; dx < scale; dx++) {
      const y = (r + margin) * scale + dy, x = (c + margin) * scale + dx;
      const idx = (y * size + x) * 4;
      rgba[idx] = 0; rgba[idx + 1] = 0; rgba[idx + 2] = 0;
    }
  }
  const erg = jsQR(rgba, size, size);
  check("jsqr " + label, !!erg && erg.data === text, erg ? "dekodiert " + JSON.stringify(erg.data.slice(0, 30)) : "nicht erkannt");
}
dekodiere("https://fkgstudents.dpdns.org/Stundenplan/#plan=%7B%221-1%22%3A%22Mathe%22%7D", "Mini-Share-URL");
dekodiere("https://fkgstudents.dpdns.org/Stundenplan/#plan=" + encodeURIComponent(JSON.stringify({ "1-1": "Mathe", "1-2": "Deutsch", "2-3": "Englisch", "5-8": "Sport", "4-7": "Geschichte" })), "Share-URL");
dekodiere("äöüß ÄÖÜ – Stundenplan für die 7b", "Umlaute");
dekodiere("Mathe", "Kurztext");
dekodiere("1-1=Mathe;1-2=Deutsch;2-3=Englisch;5-8=Sport", "Semikolon-Liste");
const faecher = ["Mathe", "Deutsch", "Englisch", "Biologie", "Chemie", "Physik", "Geschichte", "Erdkunde", "Sport", "Kunst"];
for (let i = 0; i < 15; i++) {
  const plan = {};
  const n = 1 + Math.floor(rnd() * 25);
  for (let j = 0; j < n; j++) plan[(1 + Math.floor(rnd() * 5)) + "-" + (1 + Math.floor(rnd() * 9))] = faecher[Math.floor(rnd() * faecher.length)];
  dekodiere("https://fkgstudents.dpdns.org/Stundenplan/#plan=" + encodeURIComponent(JSON.stringify(plan)), "Zufallsplan #" + (i + 1));
}

// ---- 3) SVG-Ausgabe ----
const svg = FkgQr.qrSvg("Mathe");
check("SVG ist wohlgeformt (schwarz auf weiß)", !!svg && svg.startsWith("<svg") && svg.includes('fill="#ffffff"') && svg.includes('fill="#000000"') && svg.includes("viewBox"));
check("SVG hat Ruhezone (viewBox größer als Modulmatrix)", !!svg && /viewBox="0 0 (\d+) /.test(svg) && parseInt(svg.match(/viewBox="0 0 (\d+) /)[1], 10) > 21 * 4);
check("SVG für zu langen Text ist null", FkgQr.qrSvg("x".repeat(3000)) === null);

// ---- 4) Integration auf der echten Seite ----
function domFrom(htmlFile, scripts, url) {
  let html = readFileSync(join(root, htmlFile), "utf8");
  html = html.replace(/<script[^>]*src="[^"]*"[^>]*><\/script>/g, "");
  for (const src of scripts) {
    html = html.replace("</body>", "<script>" + readFileSync(join(root, src), "utf8") + "</script></body>");
  }
  return new JSDOM(html, {
    url, runScripts: "dangerously", pretendToBeVisual: true,
    beforeParse(w) {
      w.matchMedia = q => ({ matches: false, media: q, addListener(){}, removeListener(){}, addEventListener(){}, removeEventListener(){} });
      w.HTMLCanvasElement.prototype.getContext = () => null;
      w.confirm = () => true;
    }
  });
}
{
  const dom = domFrom("Stundenplan/index.html", ["Stundenplan/qr.js", "Stundenplan/app.js"], "https://fkgstudents.dpdns.org/Stundenplan/");
  const w = dom.window, d = w.document;
  w.localStorage.setItem("fkg_stundenplan_v1", JSON.stringify({ "1-1": "Mathe", "2-3": "Deutsch", "5-8": "Sport" }));
  d.getElementById("shareBtn").click();
  const box = d.getElementById("qrBox");
  const code = d.getElementById("qrCode");
  check("Seite: QR-Box erscheint beim Teilen", !box.hidden);
  const el = code.querySelector("svg");
  check("Seite: QR-SVG wird gerendert", !!el);
  check("Seite: QR ist schwarz auf weiß (scanbar im Dunkelmodus)", !!el && !!el.querySelector('rect[fill="#ffffff"]') && !!el.querySelector('path[fill="#000000"]'));
  check("Seite: Hinweistext vorhanden", /QR-Code scannen, um den Plan zu öffnen\./.test(d.getElementById("qrBox").textContent));
  // Der QR muss exakt den geteilten Link kodieren (Pfaddaten vergleichen,
  // jsdom normalisiert die SVG-Serialisierung)
  const link = d.getElementById("shareLink").value;
  const sollSvg = w.FkgQr.qrSvg(link);
  const sollPfad = sollSvg.match(/ d="([^"]+)"/)[1];
  const istPfad = el.querySelector("path").getAttribute("d");
  check("Seite: QR kodiert exakt den Share-Link", istPfad === sollPfad);
  dom.window.close();
}
{
  // Ohne eingetragene Fächer: keine QR-Box
  const dom = domFrom("Stundenplan/index.html", ["Stundenplan/qr.js", "Stundenplan/app.js"], "https://fkgstudents.dpdns.org/Stundenplan/");
  const d = dom.window.document;
  d.getElementById("shareBtn").click();
  check("Seite: leerer Plan zeigt keinen QR-Code", d.getElementById("qrBox").hidden === true);
  dom.window.close();
}
{
  // Ohne qr.js (z. B. alter Cache): Link-Teilen funktioniert weiterhin, kein Absturz
  const dom = domFrom("Stundenplan/index.html", ["Stundenplan/app.js"], "https://fkgstudents.dpdns.org/Stundenplan/");
  const w = dom.window, d = w.document;
  w.localStorage.setItem("fkg_stundenplan_v1", JSON.stringify({ "1-1": "Mathe" }));
  d.getElementById("shareBtn").click();
  check("Seite: ohne qr.js bleibt der Link nutzbar und die QR-Box verborgen",
    d.getElementById("shareLink").value.includes("#plan=") && d.getElementById("qrBox").hidden === true);
  dom.window.close();
}

// ---- 5) Statisch: Einbindung + Offline-Cache ----
{
  const html = readFileSync(join(root, "Stundenplan/index.html"), "utf8");
  check("index.html bindet qr.js vor app.js ein", html.indexOf('src="qr.js"') !== -1 && html.indexOf('src="qr.js"') < html.indexOf('src="app.js"'));
  const sw = readFileSync(join(root, "sw.js"), "utf8");
  check("sw.js cacht /Stundenplan/qr.js (offline)", sw.includes('"/Stundenplan/qr.js"'));
}

console.log("\nQR-TESTS: " + pass + " PASS / " + fail + " FAIL");
fails.forEach(f => console.log("  FAIL:", f));
process.exit(fail ? 1 : 0);
