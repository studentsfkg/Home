// KI-Partie-Review: holt am Partieende eine Auswertung vom KI-Trainer.
//
// Die Anfrage geht an die Edge Function "chess-review". Dort liegt der
// Gemini-Schlüssel als Secret (GEMINI_API_KEY) – im Browser gibt es
// niemals Schlüssel, nur Spielcode und das eigene Sitzungs-Token.
// Das Review enthält einen Eintrag JEDEM Halbzug: Vorteilswert (±Bauern),
// Symbol (!! bis ??) und einen Kurzkommentar.

const SUPABASE_URL = "https://rsshyrnohmiotwohspvw.supabase.co";
// Öffentlicher Schlüssel (wie auf den anderen Seiten). Er erlaubt nur,
// die Function aufzurufen – die Datenbank ist für Clients gesperrt.
const SUPABASE_KEY = "sb_publishable_olgYybAcmvNySIl_-xyknw_41MZ_XXR";
const ENDPOINT = SUPABASE_URL + "/functions/v1/chess-review";

// Der Button ist für beendete Partien da: online (mit Sitzung) und lokal
// (gegen Computer / zu zweit am Gerät) – dort gehen die Züge direkt mit.
export function reviewButtonVisible({ mode, finished, hasSession }) {
  if (!finished) return false;
  if (mode === "online") return Boolean(hasSession);
  return mode === "bot" || mode === "local";
}

// Zufällige Browser-Kennung NUR zur Tages-Begrenzung der lokalen Reviews
// (kein Name, keine personenbezogene Daten).
export function reviewClientId(storage = globalThis.localStorage) {
  const KEY = "fkg-review-client";
  try {
    let id = storage?.getItem(KEY);
    if (!id) {
      const uuid = globalThis.crypto?.randomUUID?.() ??
        (Math.random().toString(16).slice(2) + Date.now().toString(16));
      id = uuid.replace(/-/g, "").slice(0, 32);
      storage?.setItem(KEY, id);
    }
    return id;
  } catch {
    return "anonymous";
  }
}

async function postReview(payload, fetchImpl) {
  let response;
  try {
    response = await fetchImpl(ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "apikey": SUPABASE_KEY,
        "Authorization": "Bearer " + SUPABASE_KEY
      },
      body: JSON.stringify(payload)
    });
  } catch {
    throw { network: true, message: "Keine Verbindung zum Server." };
  }

  let data = {};
  try {
    data = await response.json();
  } catch { /* leere Antwort */ }

  if (!response.ok) {
    throw {
      status: response.status,
      message: data?.error || "Der Server hat nicht geantwortet."
    };
  }
  return data;
}

// Fordert das Review einer Online-Partie an (Spielcode + Sitzungs-Token).
// Wirft { status?, network?, message } bei Fehlern.
export async function requestReview(code, token, fetchImpl = fetch) {
  return postReview({ code, token }, fetchImpl);
}

// Fordert das Review einer lokalen Partie an (Bot / zu zweit am Gerät):
// die Züge gehen direkt mit, begrenzt durch eine Tages-Rate pro Browser.
export async function requestLocalReview(moves, result, reason, client, fetchImpl = fetch) {
  return postReview({ kind: "local", moves, result, reason, client }, fetchImpl);
}

const HTML_ESCAPES = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;"
};

function esc(value) {
  return String(value ?? "").replace(/[&<>\"']/g, ch => HTML_ESCAPES[ch]);
}

// Symbole wie in der lokalen Analyse (analysis.js) – gleiche Farben, gleiches Gefühl.
export const SYMBOL_META = {
  "!!": { id: "brilliant", label: "Brillant" },
  "!": { id: "good", label: "Gut" },
  "·": { id: "standard", label: "Standard" },
  "?!": { id: "inaccuracy", label: "Okay" },
  "?": { id: "mistake", label: "Fehler" },
  "??": { id: "blunder", label: "Schwachsinn" }
};

function symbolMeta(symbol) {
  return SYMBOL_META[String(symbol ?? "")] || SYMBOL_META["·"];
}

// Vorteilswert wie in der Analyse: "+1.2" = weiß steht besser, "±M" = Matt.
export function formatVorteil(v) {
  if (v === null || v === undefined || v === "") return "–";
  const n = Number(v);
  if (!Number.isFinite(n)) return "–";
  const clamped = Math.max(-99, Math.min(99, n));
  if (Math.abs(clamped) >= 90) return clamped > 0 ? "+M" : "-M";
  return (clamped > 0 ? "+" : "") + clamped.toFixed(1);
}

function moveLabel(index, zug) {
  const num = Math.floor(index / 2) + 1;
  const prefix = index % 2 === 0 ? `${num}. ` : `${num}... `;
  return esc(prefix + String(zug ?? ""));
}

// Kleiner Vorteilsbalken: Mitte = ausgeglichen, ±5 Bauern = volle Breite.
// Es werden ausschließlich berechnete Zahlen in die Stile geschrieben.
function evalBar(v) {
  const n = Number.isFinite(Number(v)) ? Math.max(-5, Math.min(5, Number(v))) : 0;
  const pct = Math.abs(n) / 5 * 50;
  const left = n >= 0 ? 50 : 50 - pct;
  const sign = n < 0 ? " review-evalbar--neg" : "";
  return `<span class="review-evalbar${sign}" aria-hidden="true"><i style="left:${left.toFixed(1)}%;width:${pct.toFixed(1)}%"></i></span>`;
}

// Vorteilsverlauf über die ganze Partie (SVG, nur Zahlen – kein KI-Text).
export function reviewChart(zuege) {
  const list = Array.isArray(zuege) ? zuege : [];
  if (list.length < 2) return "";
  const points = list.map((z, i) => {
    const raw = Number(z?.vorteil);
    const v = Number.isFinite(raw) ? Math.max(-5, Math.min(5, raw)) : 0;
    const x = (i / (list.length - 1)) * 320;
    const y = 50 - (v / 5) * 44;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(" ");
  return `<svg class="review-chart" viewBox="0 0 320 100" role="img" aria-label="Vorteilsverlauf der Partie">` +
    `<rect class="review-chart-bg" x="0" y="6" width="320" height="88" rx="8"></rect>` +
    `<line class="review-chart-mid" x1="0" y1="50" x2="320" y2="50"></line>` +
    `<polyline class="review-chart-line" points="${points}"></polyline>` +
    `</svg>`;
}

function moveRow(entry, index) {
  const meta = symbolMeta(entry?.symbol);
  const kurz = esc(entry?.kurz ?? "");
  return `<li class="review-move review-move--${meta.id}">` +
    `<span class="review-move-head">` +
    `<span class="review-move-label">${moveLabel(index, entry?.zug)}</span>` +
    `<span class="review-symbol review-symbol--${meta.id}" title="${meta.label}">${esc(entry?.symbol ?? "·")}</span>` +
    `<span class="review-move-eval">${esc(formatVorteil(entry?.vorteil))}</span>` +
    evalBar(entry?.vorteil) +
    `</span>` +
    (kurz ? `<p class="review-move-comment">${kurz}</p>` : "") +
    `</li>`;
}

function movesSection(zuege) {
  if (!zuege.length) return "";
  return `<h4>Zug für Zug</h4>` +
    reviewChart(zuege) +
    `<ol class="review-moves">` +
    zuege.map((z, i) => moveRow(z, i)).join("") +
    `</ol>`;
}

function listSection(title, items, render) {
  if (!items.length) return "";
  return `<h4>${title}</h4><ul class="review-list">` +
    items.map(render).join("") +
    `</ul>`;
}

// Baut das Review-HTML. ALLES Textliche wird maskiert – die KI-Antwort ist
// fremder Text und darf kein HTML in die Seite einschleusen.
export function reviewToHTML(review) {
  const gesamt = esc(review?.gesamteindruck ?? "");
  const momente = Array.isArray(review?.schluesselmomente) ? review.schluesselmomente : [];
  const fehler = Array.isArray(review?.fehler) ? review.fehler : [];
  const lernpunkte = Array.isArray(review?.lernpunkte) ? review.lernpunkte : [];
  const zuege = Array.isArray(review?.zuege)
    ? review.zuege.filter(z => z && typeof z === "object")
    : [];

  let html = "";
  if (gesamt) html += `<p class="review-text">${gesamt}</p>`;
  html += movesSection(zuege);

  html += listSection("Schlüsselmomente", momente, moment => {
    const zug = esc(moment?.zug ?? "");
    const erklaerung = esc(moment?.erklaerung ?? "");
    return `<li><strong>${zug}</strong>${zug && erklaerung ? " – " : ""}${erklaerung}</li>`;
  });

  html += listSection("Fehler", fehler, fehlerEintrag => {
    const zug = esc(fehlerEintrag?.zug ?? "");
    const was = esc(fehlerEintrag?.was ?? "");
    return `<li><strong>${zug}</strong>${zug && was ? " – " : ""}${was}</li>`;
  });

  html += listSection("Lernpunkte", lernpunkte, punkt => `<li>${esc(punkt)}</li>`);

  return html;
}

// Zustände in der Oberfläche: idle | loading | done | error.
export function renderReviewInto(statusEl, bodyEl, view) {
  if (!statusEl || !bodyEl) return;
  if (view?.state === "loading") {
    statusEl.textContent = view.message || "Der KI-Trainer schaut sich die Partie an …";
    bodyEl.innerHTML = "";
  } else if (view?.state === "error") {
    statusEl.textContent = view.message || "Das Review konnte nicht erstellt werden.";
    bodyEl.innerHTML = "";
  } else if (view?.state === "done") {
    statusEl.textContent = "Review erstellt – unten findest du die Auswertung.";
    bodyEl.innerHTML = reviewToHTML(view.review);
  } else {
    statusEl.textContent = "Noch kein Review erstellt.";
    bodyEl.innerHTML = "";
  }
}
