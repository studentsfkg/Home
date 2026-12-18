// KI-Partie-Review: holt am Partieende eine kurze Auswertung vom KI-Trainer.
//
// Die Anfrage geht an die Edge Function "chess-review". Dort liegt der
// Arena-API-Schlüssel als Secret (ARENA_API_KEY) – im Browser gibt es
// niemals Schlüssel, nur Spielcode und das eigene Sitzungs-Token.

const SUPABASE_URL = "https://rsshyrnohmiotwohspvw.supabase.co";
// Öffentlicher Schlüssel (wie auf den anderen Seiten). Er erlaubt nur,
// die Function aufzurufen – die Datenbank ist für Clients gesperrt.
const SUPABASE_KEY = "sb_publishable_olgYybAcmvNySIl_-xyknw_41MZ_XXR";
const ENDPOINT = SUPABASE_URL + "/functions/v1/chess-review";

// Der Button ist nur für echte Spieler einer beendeten Online-Partie da.
export function reviewButtonVisible({ mode, finished, hasSession }) {
  return mode === "online" && Boolean(finished) && Boolean(hasSession);
}

// Fordert das Review an. Wirft { status?, network?, message } bei Fehlern.
export async function requestReview(code, token, fetchImpl = fetch) {
  let response;
  try {
    response = await fetchImpl(ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "apikey": SUPABASE_KEY,
        "Authorization": "Bearer " + SUPABASE_KEY
      },
      body: JSON.stringify({ code, token })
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

const HTML_ESCAPES = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;"
};

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, ch => HTML_ESCAPES[ch]);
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
  const gesamt = esc(review?.gesamteindrung ?? "");
  const momente = Array.isArray(review?.schluesselmomente) ? review.schluesselmomente : [];
  const fehler = Array.isArray(review?.fehler) ? review.fehler : [];
  const lernpunkte = Array.isArray(review?.lernpunkte) ? review.lernpunkte : [];

  let html = "";
  if (gesamt) html += `<p class="review-text">${gesamt}</p>`;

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
