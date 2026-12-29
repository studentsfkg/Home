// Schulzeit-Sperre (Spiele): Mo–Fr 08:00–13:00 lokal sperren, Zeiten per
// FKG_SCHULZEIT / FKGSchulzeit.setOverride() bearbeitbar.
// Aufruf: node tests/schulzeit.test.mjs   (benötigt: npm install jsdom)

import { JSDOM } from "jsdom";
import { readFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
let pass = 0, fail = 0;
const fails = [];
function check(name, ok, detail = "") {
  if (ok) pass++; else { fail++; fails.push(name + (detail ? " → " + detail : "")); }
}

function loadDom(htmlFile, scriptFile, url) {
  let html = readFileSync(join(root, htmlFile), "utf8");
  html = html.replace(/<script[^>]*src="[^"]*"[^>]*><\/script>/g, "");
  html = html.replace("</body>", "<script>" + readFileSync(join(root, scriptFile), "utf8") + "</script></body>");
  const dom = new JSDOM(html, {
    url,
    runScripts: "dangerously",
    pretendToBeVisual: true,
    beforeParse(w) {
      w.matchMedia = q => ({ matches: false, media: q, addListener(){}, removeListener(){}, addEventListener(){}, removeEventListener(){} });
    }
  });
  return new Promise(resolve => {
    if (dom.window.document.readyState === "complete") resolve(dom);
    else dom.window.addEventListener("load", () => resolve(dom), { once: true });
  });
}

function findButton(doc, text) {
  return [...doc.querySelectorAll("button")].find(b => b.textContent.trim() === text);
}

// ---- Reine Zeitlogik ----
{
  const dom = await loadDom("Spiele/index.html", "assets/schulzeit.js", "https://fkgstudents.dpdns.org/Spiele/");
  const w = dom.window;
  const api = w.FKGSchulzeit;
  check("Schulzeit: API + Config global verfügbar", !!api && !!w.FKG_SCHULZEIT);
  check("Schulzeit: Standard Mo–Fr 08:00–13:00", w.FKG_SCHULZEIT.start === "08:00" && w.FKG_SCHULZEIT.end === "13:00" && JSON.stringify(w.FKG_SCHULZEIT.days) === "[1,2,3,4,5]");

  const at = (day, h, m = 0) => new w.Date(2026, 11, day, h, m);
  // 28.12.2026 = Montag, 26.12.2026 = Samstag, 27.12.2026 = Sonntag
  check("Montag 07:59 offen", api.isLockedAt(at(28, 7, 59)) === false);
  check("Montag 08:00 gesperrt", api.isLockedAt(at(28, 8, 0)) === true);
  check("Montag 12:59 gesperrt", api.isLockedAt(at(28, 12, 59)) === true);
  check("Montag 13:00 offen", api.isLockedAt(at(28, 13, 0)) === false);
  check("Samstag 10:00 offen", api.isLockedAt(at(26, 10, 0)) === false);
  check("Sonntag 10:00 offen", api.isLockedAt(at(27, 10, 0)) === false);

  // Zeiten im Quelltext/DevTools bearbeiten
  w.FKG_SCHULZEIT.end = "09:00";
  check("Bearbeitete Endzeit 09:00 greift", api.isLockedAt(at(28, 9, 0)) === false && api.isLockedAt(at(28, 8, 30)) === true);
  w.FKG_SCHULZEIT.end = "13:00";
  w.FKG_SCHULZEIT.enabled = false;
  check("enabled=false schaltet Sperre ab", api.isLockedAt(at(28, 10, 0)) === false);
  w.FKG_SCHULZEIT.enabled = true;

  // Override (Testzeit) statt Gerätezeit
  api.setOverride("2026-12-28T09:00:00");
  check("Override Montag 09:00 sperrt", api.isLocked() === true);
  api.setOverride("2026-12-28T14:00:00");
  check("Override Montag 14:00 öffnet", api.isLocked() === false);
  api.clearOverride();
  dom.window.close();
}

// ---- Overlay + Info-Button auf der echten Spiele-Seite ----
{
  const dom = await loadDom("Spiele/index.html", "assets/schulzeit.js", "https://fkgstudents.dpdns.org/Spiele/");
  const w = dom.window, d = w.document;

  w.FKGSchulzeit.setOverride("2026-12-26T10:00:00"); // Samstag
  check("Overlay: Wochenende kein Overlay", !d.querySelector(".fkg-schulzeit-overlay"));

  w.FKGSchulzeit.setOverride("2026-12-28T09:00:00"); // Montag 09:00
  const overlay = d.querySelector(".fkg-schulzeit-overlay");
  check("Overlay: Schulzeit zeigt Sperre", !!overlay);
  check("Overlay: Hinweis auf Schulzeit", !!overlay && /während der Schulzeit/.test(overlay.textContent));
  check("Overlay: erkannte Zeit wird angezeigt", !!overlay && /Erkannte Gerätezeit:/.test(overlay.textContent) && /Montag/.test(overlay.textContent));
  check("Overlay: Regel wird angezeigt", !!overlay && /08:00–13:00/.test(overlay.textContent));

  const infoBtn = findButton(d, "Info");
  check("Overlay: Info-Button vorhanden", !!infoBtn);
  if (infoBtn) infoBtn.click();
  const panel = d.getElementById("fkg-schulzeit-info");
  check("Info: Panel öffnet sich", !!panel && panel.hidden === false);
  check("Info: zeigt Bearbeitungs-Snippet für DevTools", !!panel && panel.textContent.includes("FKG_SCHULZEIT.end") && panel.textContent.includes("FKGSchulzeit.setOverride"));
  check("Info: aria-expanded gesetzt", !!infoBtn && infoBtn.getAttribute("aria-expanded") === "true");

  // Tastatur: Spiel-Tasten hinter der Sperre blockiert, Overlay-Bedienung frei
  const arrow = new w.KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true, cancelable: true });
  d.body.dispatchEvent(arrow);
  check("Tastatur: Pfeiltaste auf Seite wird gesperrt", arrow.defaultPrevented === true);
  const tab = new w.KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true });
  d.body.dispatchEvent(tab);
  check("Tastatur: Tab-Navigation bleibt möglich", tab.defaultPrevented === false);
  const enterOnInfo = new w.KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
  if (infoBtn) infoBtn.dispatchEvent(enterOnInfo);
  check("Tastatur: Enter auf Info-Button bleibt möglich", !!infoBtn && enterOnInfo.defaultPrevented === false);

  // Per Override entsperren + „Erneut prüfen“ simulation über refresh()
  w.FKGSchulzeit.setOverride("2026-12-28T14:00:00");
  check("Override 14:00 entfernt Overlay", !d.querySelector(".fkg-schulzeit-overlay"));
  check("html-Klasse wird entfernt", !d.documentElement.classList.contains("fkg-schulzeit-gesperrt"));

  w.FKGSchulzeit.clearOverride();
  dom.window.close();
}

// ---- Einbindung in allen Spiele-Seiten + Service Worker ----
{
  const pages = [
    "Spiele/index.html",
    "Spiele/BlockBlast/index.html",
    "Spiele/Minesweeper/index.html",
    "Spiele/Schach/index.html",
    "Spiele/SchiffeVersenken/index.html",
    "Spiele/Snake/index.html",
    "Spiele/StadtTycoon/index.html",
    "Spiele/Sudoku/index.html",
    "Spiele/TicTacToe/index.html",
    "Spiele/VierGewinnt/index.html",
    "Spiele/Wordle/index.html"
  ];
  pages.forEach(p => {
    check(`Einbindung: ${p}`, readFileSync(join(root, p), "utf8").includes("/assets/schulzeit.js"));
  });
  const sw = readFileSync(join(root, "sw.js"), "utf8");
  check("SW: schulzeit.js im Cache", sw.includes("\"/assets/schulzeit.js\""));
  check("SW: Cache-Version v96", sw.includes("fkg-students-v96"));
}

console.log(`\nSchulzeit-Tests: ${pass} bestanden, ${fail} fehlgeschlagen`);
if (fails.length) console.log("Fehler:\n- " + fails.join("\n- "));
process.exit(fail ? 1 : 0);
