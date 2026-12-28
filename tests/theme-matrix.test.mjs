// Theme-Dauertest: prüft JEDE Akzentfarbe × jedes Farbschema × jeden Hintergrund
// gegen die echten Seiten-Dateien, dazu die Migrationsfälle und als Regression
// den Browser-Formular-Restore-Bug (12/2026): Safari/Chrome stellen beim
// Zurück-Navigieren alte Formularwerte wieder her – dadurch wurden früher
// alte Akzentfarben mitsamt Versionsnummer zurückgespeichert.
// Aufruf: node tests/theme-matrix.test.mjs   (benötigt: npm install jsdom)

import { JSDOM } from "jsdom";
import { readFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const themeSrc = readFileSync(join(root, "assets/theme.js"), "utf8");
const einstRaw = readFileSync(join(root, "Einstellungen/index.html"), "utf8");
const navSrc = readFileSync(join(root, "assets/navigation.js"), "utf8");

let pass = 0, fail = 0;
const fails = [];
function check(name, ok, detail = "") {
  if (ok) pass++; else { fail++; fails.push(name + (detail ? " → " + detail : "")); }
}

function makeDom(html, stored, osDark = false) {
  const src = html
    .replace(/<script src="\/assets\/theme.js"><\/script>/, "<script>" + themeSrc + "</script>")
    .replace(/<script src="\/assets\/navigation.js"><\/script>/, "");
  return new JSDOM(src, {
    url: "https://fkgstudents.dpdns.org/Einstellungen/",
    runScripts: "dangerously",
    pretendToBeVisual: true,
    beforeParse(w) {
      if (stored != null) w.localStorage.setItem("fkgStudentsTheme", stored);
      w.matchMedia = q => ({ matches: q.includes("dark") ? osDark : false, media: q, addListener(){}, removeListener(){}, addEventListener(){}, removeEventListener(){} });
      w.HTMLCanvasElement.prototype.getContext = () => null;
    }
  });
}

// ---- 1) Volle Matrix: 9 Akzente × 4 Modi × 4 Hintergründe = 144 Kombinationen ----
const accents = ["#0071e3", "#34c759", "#ff9500", "#ff3b30", "#af52de", "#5856d6", "#ff2d55", "#8e8e93", "#123456"];
const modes = [["light", false], ["dark", false], ["system", true], ["system", false]];
const backgrounds = ["default", "midnight", "soft", "ocean"];
const bgMap = {
  default: ["#ffffff", "#000000"], midnight: ["#f5f5f7", "#0d0d0f"],
  soft: ["#fbfbfd", "#1c1c1e"], ocean: ["#f2f6fa", "#0b1b26"]
};
for (const accent of accents) {
  for (const [mode, osDark] of modes) {
    for (const bg of backgrounds) {
      const stored = JSON.stringify({ colorMode: mode, accent, background: bg, style: "modern", fontSize: "normal", animations: true, designVersion: 5 });
      const dom = makeDom('<!DOCTYPE html><html><head><script src="/assets/theme.js"></script></head><body></body></html>', stored, osDark);
      const el = dom.window.document.documentElement;
      const dark = mode === "dark" || (mode === "system" && osDark);
      const ok = el.dataset.theme === (dark ? "dark" : "light") &&
        el.style.getPropertyValue("--accent") === accent &&
        el.style.getPropertyValue("--user-accent") === accent &&
        el.style.getPropertyValue("--bg") === bgMap[bg][dark ? 1 : 0];
      check(`Matrix ${accent}/${mode}${osDark ? "(OS dunkel)" : ""}/${bg}`, ok,
        `${el.dataset.theme}/${el.style.getPropertyValue("--accent")}/${el.style.getPropertyValue("--bg")}`);
      dom.window.close();
    }
  }
}

// ---- 2) Migration: Altbestände werden einmalig auf hell + #0071E3 gesetzt ----
const migrations = [
  ["Neuutzer: nichts gespeichert", null, "light", "#0071e3"],
  ["Ohne Stand: system + lila (iPad-Fall)", JSON.stringify({ colorMode: "system", accent: "#af52de" }), "light", "#0071e3"],
  ["Stand 2: dunkel + Indigo (Handy-Fall)", JSON.stringify({ colorMode: "dark", accent: "#5856d6", designVersion: 2 }), "light", "#0071e3"],
  ["Stand 3: dunkel + rot", JSON.stringify({ colorMode: "dark", accent: "#ff3b30", designVersion: 3 }), "light", "#0071e3"],
  ["Stand 4: dunkel + Indigo (Restore-Opfer)", JSON.stringify({ colorMode: "dark", accent: "#5856d6", designVersion: 4 }), "light", "#0071e3"],
  ["Stand 5 bewusst gewählt: dunkel + rot bleibt", JSON.stringify({ colorMode: "dark", accent: "#ff3b30", designVersion: 5 }), "dark", "#ff3b30"],
];
for (const [name, stored, expTheme, expAccent] of migrations) {
  const dom = makeDom('<!DOCTYPE html><html><head><script src="/assets/theme.js"></script></head><body></body></html>', stored);
  const el = dom.window.document.documentElement;
  check(`Migration ${name}`, el.dataset.theme === expTheme && el.style.getPropertyValue("--accent") === expAccent,
    `${el.dataset.theme}/${el.style.getPropertyValue("--accent")}`);
  if (stored != null && JSON.parse(stored).designVersion !== 5) {
    const now = JSON.parse(dom.window.localStorage.getItem("fkgStudentsTheme"));
    check(`Migration ${name}: Ergebnis zurückgespeichert`, now.designVersion === 5 && now.colorMode === "light" && now.accent === "#0071e3",
      JSON.stringify(now));
  }
  dom.window.close();
}

// ---- 3) Regression Formular-Restore: alte Werte dürfen NICHT gespeichert werden ----
{
  const oldStored = JSON.stringify({ colorMode: "dark", accent: "#5856d6", background: "default", style: "modern", fontSize: "normal", animations: true });
  const dom = makeDom(einstRaw, oldStored);
  const w = dom.window, d = w.document;
  const ls = () => JSON.parse(w.localStorage.getItem("fkgStudentsTheme"));

  check("Restore: nach Laden gilt hell + #0071e3", d.documentElement.dataset.theme === "light" && d.documentElement.style.getPropertyValue("--accent") === "#0071e3");
  check("Restore: color-Feld zeigt #0071e3", d.getElementById("customAccent").value.toLowerCase() === "#0071e3", d.getElementById("customAccent").value);
  check("Restore: Modus-Auswahl zeigt hell", d.getElementById("colorMode").value === "light", d.getElementById("colorMode").value);

  // Simuliertes Browser-Restore direkt nach dem Laden: alte Werte + Events
  d.getElementById("customAccent").value = "#5856d6";
  d.getElementById("customAccent").dispatchEvent(new w.Event("input", { bubbles: true }));
  d.getElementById("colorMode").value = "dark";
  d.getElementById("colorMode").dispatchEvent(new w.Event("change", { bubbles: true }));
  const now = ls();
  check("Restore: alte Werte NICHT gespeichert", now.colorMode === "light" && now.accent === "#0071e3" && now.designVersion === 5, JSON.stringify(now));
  check("Restore: Formular zurückgesetzt", d.getElementById("customAccent").value.toLowerCase() === "#0071e3" && d.getElementById("colorMode").value === "light");

  // Echte Nutzeränderung NACH der Ruhephase wird ganz normal gespeichert
  await new Promise(r => setTimeout(r, 650));
  d.getElementById("colorMode").value = "dark";
  d.getElementById("colorMode").dispatchEvent(new w.Event("change", { bubbles: true }));
  const after = ls();
  check("Echte Änderung nach Ruhephase wird gespeichert", after.colorMode === "dark" && after.designVersion === 5, JSON.stringify(after));
  dom.window.close();
}

// ---- 4) Akzentfarben-Auswahl: Ring wandert mit und Klick wirkt sofort ----
{
  const stored = JSON.stringify({ colorMode: "light", accent: "#0071e3", background: "default", style: "modern", fontSize: "normal", animations: true, designVersion: 5 });
  const dom = makeDom(einstRaw, stored);
  const w = dom.window, d = w.document;
  const swatches = [...d.querySelectorAll(".color-choice")];
  check("Farbwahl: 8 Presets werden angezeigt", swatches.length === 8, String(swatches.length));
  check("Farbwahl: genau ein Ring, auf der aktuellen Farbe", d.querySelectorAll(".color-choice.selected").length === 1 && swatches[0].classList.contains("selected"));
  // Klick DIREKT nach dem Laden (innerhalb der 500-ms-Restore-Sperre) muss wirken
  const rot = swatches[3]; // #ff3b30
  rot.click();
  const now = JSON.parse(w.localStorage.getItem("fkgStudentsTheme"));
  check("Farbwahl: Klick speichert sofort (auch direkt nach dem Laden)", now.accent === "#ff3b30", JSON.stringify(now));
  const swatches2 = [...d.querySelectorAll(".color-choice")]; // Presets werden neu gerendert
  check("Farbwahl: Ring wandert zur geklickten Farbe", swatches2[3].classList.contains("selected") && d.querySelectorAll(".color-choice.selected").length === 1);
  check("Farbwahl: Seite übernimmt die Farbe sofort", d.documentElement.style.getPropertyValue("--accent") === "#ff3b30", d.documentElement.style.getPropertyValue("--accent"));
  dom.window.close();
}

// ---- 5) Statische Checks ----
check("Einstellungen: verstecktes Akzentfeld + Farbrad vorhanden", /type="hidden" id="customAccent" value="#0071e3"/.test(einstRaw) && /id="colorWheel"/.test(einstRaw) && /id="colorBrightness"/.test(einstRaw) && /id="accentHex"/.test(einstRaw));
check("Einstellungen: autocomplete=off an der Modus-Auswahl", /<select id="colorMode" autocomplete="off">/.test(einstRaw));
check("navigation.js: kein doppeltes Nachladen von theme.js", /script\[src\*="theme\.js"\]/.test(navSrc));
check("navigation.js: keine dunkel-hardcodierten Sidebar-Farben", !/rgba\(255,255,255,\.09\)/.test(navSrc) && !/#a0a9bd/.test(navSrc));
check("theme.js: Migration auf Stand 5", /designVersion !== 5/.test(themeSrc));
check("Einstellungen: Auswahl-Ring nutzt --text (in hell und dunkel sichtbar)", /\.color-choice\.selected \{[^}]*outline: 2px solid var\(--text/.test(einstRaw) && !/outline: 2px solid white/.test(einstRaw));

// ---- 6) Farbrad: Tastatur, Helligkeit und Hex-Feld übernehmen jede Farbe ----
{
  const stored = JSON.stringify({ colorMode: "light", accent: "#0071e3", background: "default", style: "modern", fontSize: "normal", animations: true, designVersion: 5 });
  const dom = makeDom(einstRaw, stored);
  const w = dom.window, d = w.document;
  const ls = () => JSON.parse(w.localStorage.getItem("fkgStudentsTheme"));
  const wheel = d.getElementById("colorWheel");

  check("Farbrad: Canvas + Marker + Hex-Feld da", !!wheel && !!d.getElementById("wheelMarker") && !!d.getElementById("accentHex"));
  check("Farbrad: startet mit gespeicherter Farbe", d.getElementById("accentHex").value === "#0071e3", d.getElementById("accentHex").value);

  // Tastatur auf dem Rad: Farbton drehen (echte Geste → wird gespeichert)
  wheel.focus();
  wheel.dispatchEvent(new w.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
  check("Farbrad: Pfeiltaste ändert die Farbe", ls().accent !== "#0071e3" && d.getElementById("accentHex").value.toLowerCase() === ls().accent.toLowerCase(),
    `${ls().accent} / ${d.getElementById("accentHex").value}`);
  const afterHue = ls().accent;

  // Helligkeits-Schieberegler dunkelt die Farbe ab
  const bright = d.getElementById("colorBrightness");
  bright.value = "40";
  bright.dispatchEvent(new w.Event("input", { bubbles: true }));
  check("Farbrad: Helligkeit wird übernommen", ls().accent !== afterHue, ls().accent);

  // Hex-Feld: beliebige Farbe exakt eintippen
  const hex = d.getElementById("accentHex");
  hex.value = "#12ab34";
  hex.dispatchEvent(new w.Event("change", { bubbles: true }));
  check("Farbrad: Hex-Wert wird exakt übernommen", ls().accent.toLowerCase() === "#12ab34", ls().accent);
  check("Farbrad: Hex-Feld zeigt gespeicherte Farbe", hex.value.toLowerCase() === "#12ab34", hex.value);

  // Ungültiger Hex-Wert wird verworfen, nichts gespeichert
  hex.value = "kaputt";
  hex.dispatchEvent(new w.Event("change", { bubbles: true }));
  check("Farbrad: ungültiger Hex-Wert wird ignoriert", ls().accent.toLowerCase() === "#12ab34" && hex.value.toLowerCase() === "#12ab34", `${ls().accent} / ${hex.value}`);

  dom.window.close();
}

console.log("===== ERGEBNIS:", pass, "PASS /", fail, "FAIL =====");
fails.forEach(f => console.log("  FAIL:", f));
process.exit(fail ? 1 : 0);
