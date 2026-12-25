// Feature-Tests (12/2026): Stundenplan teilen (Idee 2), Ideen-Abstimmung (Idee 5),
// Mensa-Favoriten (Idee 9). Läuft gegen die echten Seiten-Dateien.
// Aufruf: node tests/features.test.mjs   (benötigt: npm install jsdom)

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

// ---- 1) Stundenplan teilen: Round-Trip über den Link ----
{
  const dom = domFrom("Stundenplan/index.html", ["Stundenplan/qr.js", "Stundenplan/app.js"], "https://fkgstudents.dpdns.org/Stundenplan/");
  const w = dom.window, d = w.document;
  w.localStorage.setItem("fkg_stundenplan_v1", JSON.stringify({ "1-1": "Mathe", "2-3": "Deutsch", "5-8": "Sport" }));
  d.getElementById("shareBtn").click();
  const link = d.getElementById("shareLink").value;
  check("Stundenplan: Teilen erzeugt Link mit #plan=", link.includes("/Stundenplan/#plan="), link.slice(0, 60));
  check("Stundenplan: Link-Box sichtbar", !d.getElementById("shareBox").hidden);
  check("Stundenplan: QR-Code erscheint unter dem Link", !d.getElementById("qrBox").hidden && !!d.getElementById("qrCode").querySelector("svg"));
  check("Stundenplan: QR-Hinweis sichtbar", /QR-Code scannen/.test(d.getElementById("qrBox").textContent));

  // Empfänger öffnet den Link
  const hash = link.slice(link.indexOf("#"));
  const dom2 = domFrom("Stundenplan/index.html", ["Stundenplan/app.js"], "https://fkgstudents.dpdns.org/Stundenplan/" + hash);
  const d2 = dom2.window.document;
  check("Stundenplan: Import-Vorschau erscheint", !d2.getElementById("importBox").hidden);
  check("Stundenplan: Vorschau zeigt Fächer", d2.getElementById("importPreview").textContent.includes("Mathe") && d2.getElementById("importPreview").textContent.includes("Sport"));

  d2.getElementById("importApplyBtn").click(); // confirm() ist in jsdom nicht implementiert → window.confirm stubben
  const saved = JSON.parse(dom2.window.localStorage.getItem("fkg_stundenplan_v1") || "{}");
  check("Stundenplan: Übernehmen speichert den Plan", saved["1-1"] === "Mathe" && saved["5-8"] === "Sport" && saved["2-3"] === "Deutsch", JSON.stringify(saved));
  dom.window.close(); dom2.window.close();
}

// Ungültiger Link darf nie crashen
{
  const dom = domFrom("Stundenplan/index.html", ["Stundenplan/app.js"], "https://fkgstudents.dpdns.org/Stundenplan/#plan=kaputt%");
  check("Stundenplan: ungültiger Link wird ignoriert", dom.window.document.getElementById("importBox").hidden === true);
  dom.window.close();
}

// Leerer Plan: Tehlen-Hinweis statt leerem Link
{
  const dom = domFrom("Stundenplan/index.html", ["Stundenplan/app.js"], "https://fkgstudents.dpdns.org/Stundenplan/");
  const d = dom.window.document;
  d.getElementById("shareBtn").click();
  check("Stundenplan: leerer Plan zeigt Hinweis", /zuerst Fächer ein/.test(d.getElementById("shareMsg").textContent));
  dom.window.close();
}

// ---- 2) Mensa-Favoriten: merken, anzeigen, nächster Termin ----
{
  const dom = domFrom("Schulleben/Mensa/index.html", ["Schulleben/Mensa/favorites.js"], "https://fkgstudents.dpdns.org/Schulleben/Mensa/");
  const w = dom.window, d = w.document;
  const stars = [...d.querySelectorAll(".fav-btn")];
  check("Mensa: an jeder Tageskarte ein Stern", stars.length === 5, String(stars.length));
  check("Mensa: Hinweis ohne Favoriten sichtbar", !d.getElementById("favHint").hidden);

  // Burger (Montag) und Currywurst (Freitag) markieren
  const burger = stars.find(b => b.dataset.dish === "Burger");
  const curry = stars.find(b => b.dataset.dish === "Currywurst");
  burger.click(); curry.click();
  const stored = JSON.parse(w.localStorage.getItem("fkg_mensa_favorites_v1") || "[]");
  check("Mensa: Klick speichert Favoriten lokal", stored.includes("Burger") && stored.includes("Currywurst"), JSON.stringify(stored));
  check("Mensa: Stern wird aktiv", burger.getAttribute("aria-pressed") === "true");
  check("Mensa: Hinweis verschwindet mit Favoriten", d.getElementById("favHint").hidden === true);
  const listText = d.getElementById("favList").textContent;
  check("Mensa: Liste zeigt beide Favoriten", listText.includes("Burger") && listText.includes("Currywurst"));

  // Nächster Termin: feste Daten prüfen (21.12.2026 ist ein Montag)
  const F = w.FkgMensaFav;
  const monday = new Date(2026, 11, 21);
  const saturday = new Date(2026, 11, 26);
  check("Mensa: Montag → „heute“", F.nextText(0, monday) === "heute");
  check("Mensa: Dienstag → „morgen“", F.nextText(1, monday) === "morgen");
  check("Mensa: Freitag von Montag → „in 4 Tagen“", F.nextText(4, monday) === "in 4 Tagen");
  check("Mensa: Montag von Samstag → „in 2 Tagen“", F.nextText(0, saturday) === "in 2 Tagen", F.nextText(0, saturday));
  dom.window.close();
}

// ---- 3) Ideen-Abstimmung: Liste, Sortierung, Stimme ----
{
  const dom = domFrom("Upcoming/index.html", ["Upcoming/ideas.js"], "https://fkgstudents.dpdns.org/Upcoming/");
  const w = dom.window, d = w.document;
  const items = [
    { id: "a", title: "Alte Idee", details: "Beschreibung A", votes_count: 2, created_at: "2026-12-01T10:00:00Z" },
    { id: "b", title: "Neue Idee", details: "", votes_count: 5, created_at: "2026-12-20T10:00:00Z" },
    { id: "c", title: "Mittlere Idee", details: "Beschreibung C", votes_count: 2, created_at: "2026-12-15T10:00:00Z" }
  ];
  const container = d.createElement("div");
  let votedId = null;
  w.FkgIdeas.renderIdeas(container, items, (id) => { votedId = id; });
  const titles = [...container.querySelectorAll("h3")].map(h => h.textContent);
  check("Ideen: nach Stimmen sortiert, dann nach Datum", titles.join("|") === "Neue Idee|Mittlere Idee|Alte Idee", titles.join("|"));
  check("Ideen: Stimmenzahl korrekt", container.textContent.includes("5 Stimmen"));

  const btn = container.querySelector(".vote-btn");
  btn.click();
  check("Ideen: Klick löst Abstimmung aus", votedId === "b", String(votedId));

  // Nach dem Abstimmen: Button zeigt Danke-Status
  w.FkgIdeas.setVoted("b");
  const container2 = d.createElement("div");
  w.FkgIdeas.renderIdeas(container2, items, () => {});
  const btn2 = container2.querySelector(".vote-btn");
  check("Ideen: abgestimmte Idee zeigt Danke-Status", btn2.disabled && /Danke/.test(btn2.textContent));
  check("Ideen: leere Liste zeigt Hinweis", (() => { const c = d.createElement("div"); w.FkgIdeas.renderIdeas(c, [], () => {}); return /Noch keine freigegebenen Ideen/.test(c.textContent); })());
  dom.window.close();
}

console.log("===== ERGEBNIS:", pass, "PASS /", fail, "FAIL =====");
fails.forEach(f => console.log("  FAIL:", f));
process.exit(fail ? 1 : 0);
