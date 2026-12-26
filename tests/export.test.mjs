// Export-Tests (12/2026): Stundenplan als Bild speichern (PNG per Canvas).
// - wrapText / Layout als reine Funktionen
// - Raster-Gegenbeweis: Fake-Canvas malt echte Pixel, jsqr muss exakt den
//   Share-Link aus dem QR-Code im Bild lesen (wie im QR-Test)
// - Integration auf der echten Seite: Teilen -> Bild speichern -> Download
// Aufruf: node tests/export.test.mjs   (benötigt: npm install jsdom jsqr)

import { JSDOM } from "jsdom";
import { readFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import { createRequire } from "module";

const require = createRequire(import.meta.url);
const jsQR = require("jsqr");

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
let pass = 0, fail = 0;
const fails = [];
function check(name, ok, detail = "") {
  if (ok) pass++; else { fail++; fails.push(name + (detail ? " → " + detail : "")); }
}

// Die Periodenzeiten müssen zu Stundenplan/app.js passen (wird unten über
// die Integration auf der echten Seite gegengeprüft). Korrigierte Schulzeiten:
// 1: 8:00-8:45, 2: 8:45-9:30, 3: 9:45-10:30, 4: 10:30-11:15,
// 5: 11:30-12:10, 6: 12:10-12:55, 7: 13:00-13:45, 8: 13:45-14:30.
const PERIODS8 = [
  { nr: 1, start: 480, end: 525 }, { nr: 2, start: 525, end: 570 },
  { nr: 3, start: 585, end: 630 }, { nr: 4, start: 630, end: 675 },
  { nr: 5, start: 690, end: 730 }, { nr: 6, start: 730, end: 775 },
  { nr: 7, start: 780, end: 825 }, { nr: 8, start: 825, end: 870 }
];
const ALL_TIMES = ["08:00–08:45", "08:45–09:30", "09:45–10:30", "10:30–11:15",
  "11:30–12:10", "12:10–12:55", "13:00–13:45", "13:45–14:30"];

function domFrom(htmlFile, scripts, url) {
  let html = readFileSync(join(root, htmlFile), "utf8");
  html = html.replace(/<script[^>]*src="[^"]*"><\/script>/g, "");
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

// Fake-2D-Kontext: malt fillRect wirklich in ein RGBA-Bild (wie ein Browser),
// ignoriert Text (wird nur aufgezeichnet), misst Text mit 0.55*Schriftgröße.
function parseColor(c) {
  if (c === "black") return [0, 0, 0];
  if (c === "white") return [255, 255, 255];
  const m = /^#([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(String(c || "").trim());
  if (!m) return [0, 0, 0];
  let h = m[1];
  if (h.length === 3) h = h.split("").map(x => x + x).join("");
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
function makeFakeCtx(width, height) {
  const img = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < img.length; i += 4) { img[i] = img[i + 1] = img[i + 2] = 255; img[i + 3] = 255; }
  return {
    width, height, img, texts: [], drawn: [], canvas: null,
    fillStyle: "#000000", font: "", textAlign: "left", textBaseline: "alphabetic", lineWidth: 1,
    _sx: 1, _sy: 1,
    measureText(t) {
      const m = /(\d+(?:\.\d+)?)px/.exec(this.font || "");
      const size = m ? parseFloat(m[1]) : 16;
      return { width: String(t).length * size * 0.55 };
    },
    fillRect(x, y, w, h) {
      const X = Math.round(x * this._sx), Y = Math.round(y * this._sy);
      const W = Math.round(w * this._sx), H = Math.round(h * this._sy);
      const c = parseColor(this.fillStyle);
      for (let yy = Y; yy < Y + H; yy++) {
        if (yy < 0 || yy >= height) continue;
        for (let xx = X; xx < X + W; xx++) {
          if (xx < 0 || xx >= width) continue;
          const i = (yy * width + xx) * 4;
          img[i] = c[0]; img[i + 1] = c[1]; img[i + 2] = c[2]; img[i + 3] = 255;
        }
      }
    },
    fillText(t, x, y) { this.texts.push(String(t)); this.drawn.push({ t: String(t), x: x, y: y, font: this.font }); },
    scale(sx, sy) { this._sx *= sx; this._sy *= sy; }
  };
}
function cropDecode(ctx, rect, scale = 1) {
  const size = Math.round(rect.size * scale);
  const rgba = new Uint8ClampedArray(size * size * 4);
  const ox = Math.round(rect.x * scale), oy = Math.round(rect.y * scale);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const si = ((oy + y) * ctx.width + (ox + x)) * 4;
      const di = (y * size + x) * 4;
      rgba[di] = ctx.img[si]; rgba[di + 1] = ctx.img[si + 1];
      rgba[di + 2] = ctx.img[si + 2]; rgba[di + 3] = 255;
    }
  }
  const erg = jsQR(rgba, size, size);
  return erg ? erg.data : null;
}
const flush = () => new Promise(r => setTimeout(r, 30));

// Stub-Canvas am Fenster installieren (für die Integrations-Blocks)
function stubCanvas(w) {
  const rec = { canvases: [], toBlobType: null, downloadName: null, downloadHref: null };
  w.HTMLCanvasElement.prototype.getContext = function () {
    const ctx = makeFakeCtx(this.width, this.height);
    ctx.canvas = this;
    this._fakeCtx = ctx;
    rec.canvases.push(this);
    return ctx;
  };
  w.HTMLCanvasElement.prototype.toBlob = function (cb, type) {
    rec.toBlobType = type;
    cb(new w.Blob(["png-bytes"], { type: "image/png" }));
  };
  w.URL.createObjectURL = () => "blob:test-123";
  w.URL.revokeObjectURL = () => {};
  w.document.addEventListener("click", (e) => {
    const a = e.target && e.target.closest ? e.target.closest("a") : null;
    if (a && a.download) { rec.downloadName = a.download; rec.downloadHref = a.href; }
  }, true);
  return rec;
}

// ---- 1) wrapText: Umbruch, lange Wörter, Ellipsis ----
{
  const dom = domFrom("Stundenplan/index.html", ["Stundenplan/qr.js", "Stundenplan/export.js", "Stundenplan/app.js"], "https://fkgstudents.dpdns.org/Stundenplan/");
  const E = dom.window.FkgPlanExport;
  check("Export: Modul geladen", !!E && typeof E.wrapText === "function" && typeof E.exportPng === "function");
  const mctx = { measureText: t => ({ width: String(t).length * 10 }) };

  check("wrapText: kurzer Text bleibt einzeilig", JSON.stringify(E.wrapText(mctx, "Mathe", 100, 3)) === JSON.stringify(["Mathe"]));
  check("wrapText: exakte Breite passt noch", JSON.stringify(E.wrapText(mctx, "abcd efgh", 90, 3)) === JSON.stringify(["abcd efgh"]));
  check("wrapText: Wörter umbrechen an der Grenze",
    JSON.stringify(E.wrapText(mctx, "Mathe Deutsch Englisch", 110, 5)) === JSON.stringify(["Mathe", "Deutsch", "Englisch"]));
  const longWord = "MathematikLeistungskurs";
  const broken = E.wrapText(mctx, longWord, 100, 3);
  check("wrapText: langes Wort wird zeichenweise getrennt", broken.join("") === longWord && broken.every(l => l.length * 10 <= 100), broken.join("|"));
  const ell = E.wrapText(mctx, "Eins Zwei Drei Vier Fünf", 50, 2);
  check("wrapText: Ellipsis bei zu vielen Zeilen", ell.length === 2 && ell[1].endsWith("…") && ell.every(l => l.length * 10 <= 50), JSON.stringify(ell));
  check("wrapText: leerer Text -> keine Zeilen", E.wrapText(mctx, "", 100, 3).length === 0 && E.wrapText(mctx, "   ", 100, 3).length === 0);
  check("fmtMinutes: 480 -> 08:00, 545 -> 09:05", E.fmtMinutes(480) === "08:00" && E.fmtMinutes(545) === "09:05" && E.fmtMinutes(0) === "00:00");

  // ---- 2) Layout ----
  const lay = E.layoutPlanImage(41, 8);
  check("Layout: Breite 1344 (48 Rand + 168 Std. + 5x216)", lay.width === 1344, String(lay.width));
  check("Layout: QR-Größe (41+8 Quiet) x 6px = 294", lay.qrRect && lay.qrRect.size === 294 && lay.qrRect.module === 6, JSON.stringify(lay.qrRect));
  check("Layout: Höhe mit QR größer als ohne QR", lay.height > E.layoutPlanImage(0, 8).height);
  check("Layout: ohne Matrix kein QR-Rechteck", E.layoutPlanImage(0, 8).qrRect === null);

  // ---- 3) Zeichnen + Rückdekodierung aus dem Raster ----
  const plan = { "1-1": "Mathe", "2-3": "Deutsch", "5-8": "Sport", "3-2": "Musik" };
  const url = "https://fkgstudents.dpdns.org/Stundenplan/#plan=" + encodeURIComponent(JSON.stringify(plan));
  const matrix = dom.window.FkgQr.qrMatrix(url);
  check("Export: QR-Matrix für Share-Link vorhanden", !!matrix && matrix.length > 0);
  const lay0 = E.layoutPlanImage(matrix.length, 8);
  const ctx = makeFakeCtx(lay0.width, lay0.height);
  const layout = E.drawPlanImage(ctx, plan, matrix, PERIODS8, url);
  check("Export: Titel + Marke im Bild", ctx.texts.includes("Mein Stundenplan") && ctx.texts.includes("FKG Students"));
  check("Export: Wochentage + Std.-Kopf im Bild", ["Mo", "Di", "Mi", "Do", "Fr", "Std."].every(t => ctx.texts.includes(t)));
  check("Export: alle 8 Uhrzeiten korrekt im Bild", ALL_TIMES.every(t => ctx.texts.includes(t)), ctx.texts.filter(t => t.includes(":")).join(","));
  check("Export: Fächer im Bild", ctx.texts.includes("Mathe") && ctx.texts.includes("Deutsch") && ctx.texts.includes("Sport"));
  check("Export: QR-Hinweis im Bild", ctx.texts.includes("QR-Code scannen, um den Plan zu öffnen."));
  const decoded = cropDecode(ctx, layout.qrRect);
  check("Export: jsQR liest exakt den Share-Link aus dem Bild", decoded === url, decoded ? decoded.slice(0, 50) : "nicht erkannt");
  const pxCorner = (ctx.img[(layout.qrRect.y * ctx.width + layout.qrRect.x) * 4] === 255);
  check("Export: Ruhezone am QR ist weiß", pxCorner);
  let dark = 0;
  for (let i = 0; i < ctx.img.length; i += 4) if (ctx.img[i] < 40) dark++;
  check("Export: dunkle Pixel vorhanden (Text-Linien + QR)", dark > 500, String(dark));

  // Trennlinien: zwischen jeder Stunde muss eine Linie sein (genau die
  // Linie zwischen 7. und 8. Stunde fehlte früher). Linienfarbe #dcdce2.
  // Kopfhöhe 56 und Zellenhöhe 84 sind Layout-Konstanten aus export.js.
  function isLinePx(x, y) {
    const i = (y * ctx.width + x) * 4;
    return ctx.img[i] === 220 && ctx.img[i + 1] === 220 && ctx.img[i + 2] === 226;
  }
  const missingLines = [];
  for (let i = 1; i <= 7; i++) {
    const y = layout.tableY + 56 + 84 * i;
    if (!(isLinePx(layout.tableX + 20, y) && isLinePx(layout.tableX + 20, y + 1) &&
          isLinePx(layout.tableX + 610, y) && isLinePx(layout.tableX + 1200, y))) {
      missingLines.push(i);
    }
  }
  check("Export: Trennlinie zwischen jeder Stunde vorhanden (inkl. 7./8.)", missingLines.length === 0, "fehlend nach Stunde: " + missingLines.join(","));

  // QR-Hinweis: mittig im ganzen Bild, darf links/rechts nicht abgeschnitten sein
  const hint = ctx.drawn.find(d => d.t.startsWith("QR-Code scannen"));
  const hintSize = hint ? parseFloat((/(\d+)px/.exec(hint.font || "") || [0, "24"])[1]) : 24;
  const hintW = hint ? hint.t.length * hintSize * 0.55 : 1e9;
  check("Export: QR-Hinweis mittig im Bild und vollstaendig sichtbar",
    !!hint && hint.x === layout.width / 2 && hint.x - hintW / 2 >= 0 && hint.x + hintW / 2 <= layout.width,
    hint ? ("x=" + hint.x + " breite=" + Math.round(hintW) + " bild=" + layout.width) : "Hinweis fehlt");

  // Fallback ohne QR: Link als Text
  const ctx2 = makeFakeCtx(lay0.width, lay0.height);
  const layout2 = E.drawPlanImage(ctx2, plan, null, PERIODS8, url);
  check("Export-Fallback: kein QR-Rechteck, Bildende ohne QR", layout2.qrRect === null);
  check("Export-Fallback: Linktext im Bild", ctx2.texts.some(t => t.startsWith("https://fkgstudents.dpdns.org/Stundenplan/")), ctx2.texts.slice(-3).join(" | "));

  // Voller Plan mit langen Fächern: muss zeichnen, Ellipsis greift, QR bleibt lesbar
  const full = {};
  for (let d = 1; d <= 5; d++) for (let p = 1; p <= 8; p++) full[d + "-" + p] = "Sozialwissenschaften Vertiefungskurs";
  const urlFull = "https://fkgstudents.dpdns.org/Stundenplan/#plan=" + encodeURIComponent(JSON.stringify(full));
  const matrixFull = dom.window.FkgQr.qrMatrix(urlFull);
  check("Export voll: Matrix vorhanden", !!matrixFull);
  if (matrixFull) {
    const layF0 = E.layoutPlanImage(matrixFull.length, 8);
    const ctxF = makeFakeCtx(layF0.width, layF0.height);
    const layoutF = E.drawPlanImage(ctxF, full, matrixFull, PERIODS8, urlFull);
    check("Export voll: lange Fächer mit Ellipsis gekürzt", ctxF.texts.some(t => t.endsWith("…")));
    check("Export voll: jsQR liest den langen Link exakt", cropDecode(ctxF, layoutF.qrRect) === urlFull);
  }
  dom.window.close();
}

// ---- 4) Integration: echte Seite, Teilen -> Bild speichern ----
{
  const dom = domFrom("Stundenplan/index.html", ["Stundenplan/qr.js", "Stundenplan/export.js", "Stundenplan/app.js"], "https://fkgstudents.dpdns.org/Stundenplan/");
  const w = dom.window, d = w.document;
  const rec = stubCanvas(w);
  w.localStorage.setItem("fkg_stundenplan_v1", JSON.stringify({ "1-1": "Mathe", "2-3": "Deutsch", "5-8": "Sport" }));
  d.getElementById("shareBtn").click();
  await flush();
  const link = d.getElementById("shareLink").value;
  check("Integration: Share-Link vor dem Export gesetzt", link.includes("#plan="), link.slice(0, 50));
  check("Integration: Export-Button in der Teilen-Box", !!d.getElementById("exportBtn") && d.getElementById("exportBtn").textContent.trim() === "Bild speichern");

  d.getElementById("exportBtn").click();
  await flush(); await flush();
  check("Integration: Canvas erstellt und PNG angefordert", rec.canvases.length === 1 && rec.toBlobType === "image/png", "canvases=" + rec.canvases.length + " type=" + rec.toBlobType);
  check("Integration: Download heißt stundenplan.png", rec.downloadName === "stundenplan.png" && (rec.downloadHref || "").startsWith("blob:"), rec.downloadName + " " + rec.downloadHref);
  check("Integration: Erfolgsmeldung", /Bild gespeichert/.test(d.getElementById("shareMsg").textContent), d.getElementById("shareMsg").textContent);
  if (rec.canvases.length) {
    const cvs = rec.canvases[0], ctx = cvs._fakeCtx;
    check("Integration: PNG ist 2x skaliert (GerätePixel)", cvs.width === ctx.width && ctx._sx === 2 && cvs.width > 2000, cvs.width + "x" + cvs.height);
    check("Integration: echte Periodenzeiten aus app.js im Bild", ALL_TIMES.every(t => ctx.texts.includes(t)), ctx.texts.filter(t => t.includes(":")).slice(0, 3).join(","));
    check("Integration: Fächer im Bild", ctx.texts.includes("Mathe") && ctx.texts.includes("Sport"));
    // QR aus dem exportierten Bild zurücklesen (Gerätepixel, /2 auf logisch)
    const layHalf = { x: 0, y: 0, size: 0 };
    const E2 = w.FkgPlanExport;
    const probe = E2.layoutPlanImage(w.FkgQr.qrMatrix(link).length, 8);
    layHalf.x = probe.qrRect.x; layHalf.y = probe.qrRect.y; layHalf.size = probe.qrRect.size;
    check("Integration: QR im PNG dekodiert exakt den Share-Link", cropDecode(ctx, layHalf, 2) === link);
  }
  dom.window.close();
}

// ---- 5) Leerer Plan: kein Bild, freundliche Meldung ----
{
  const dom = domFrom("Stundenplan/index.html", ["Stundenplan/qr.js", "Stundenplan/export.js", "Stundenplan/app.js"], "https://fkgstudents.dpdns.org/Stundenplan/");
  const w = dom.window, d = w.document;
  const rec = stubCanvas(w);
  d.getElementById("exportBtn").click();
  await flush();
  check("Leer: Hinweis statt Bild", /zuerst Fächer ein/.test(d.getElementById("shareMsg").textContent), d.getElementById("shareMsg").textContent);
  check("Leer: kein Canvas, kein Download", rec.canvases.length === 0 && rec.downloadName === null);
  dom.window.close();
}

// ---- 6) Ohne qr.js (alter Stand): Export druckt Linktext statt QR ----
{
  const dom = domFrom("Stundenplan/index.html", ["Stundenplan/export.js", "Stundenplan/app.js"], "https://fkgstudents.dpdns.org/Stundenplan/");
  const w = dom.window, d = w.document;
  const rec = stubCanvas(w);
  w.localStorage.setItem("fkg_stundenplan_v1", JSON.stringify({ "1-1": "Mathe" }));
  d.getElementById("shareBtn").click();
  await flush();
  check("Ohne qr.js: Teilen funktioniert trotzdem", d.getElementById("shareLink").value.includes("#plan="));
  d.getElementById("exportBtn").click();
  await flush(); await flush();
  check("Ohne qr.js: Download trotzdem erstellt", rec.downloadName === "stundenplan.png", String(rec.downloadName));
  if (rec.canvases.length) {
    const ctx = rec.canvases[0]._fakeCtx;
    check("Ohne qr.js: Linktext im Bild", ctx.texts.some(t => t.startsWith("https://")), ctx.texts.slice(-2).join(" | "));
  }
  dom.window.close();
}

// ---- 7) Statisch: Reihenfolge, Cache, keine Netzaufrufe ----
{
  const html = readFileSync(join(root, "Stundenplan/index.html"), "utf8");
  const iQr = html.indexOf("qr.js"), iExp = html.indexOf("export.js"), iApp = html.indexOf("app.js");
  check("Statisch: qr.js -> export.js -> app.js", iQr > -1 && iExp > iQr && iApp > iExp, [iQr, iExp, iApp].join(","));
  check("Statisch: Button im HTML", /id="exportBtn"/.test(html) && /Bild speichern/.test(html));
  const sw = readFileSync(join(root, "sw.js"), "utf8");
  check("Statisch: SW v93 mit export.js im Cache", sw.includes("fkg-students-v93") && sw.includes("/Stundenplan/export.js"));
  const expSrc = readFileSync(join(root, "Stundenplan/export.js"), "utf8");
  check("Statisch: export.js ohne Netzaufrufe (offline)", !/fetch\(|XMLHttpRequest|https?:\/\//.test(expSrc));
}

console.log("===== ERGEBNIS:", pass, "PASS /", fail, "FAIL =====");
fails.forEach(f => console.log("  FAIL:", f));
process.exit(fail ? 1 : 0);
