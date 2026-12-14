// Online-Schach zu zweit: Verbindung zum Server und Sitzung im Browser.
//
// Ablauf: Einer legt ein Spiel an und bekommt einen 6-stelligen Code.
// Der andere gibt den Code ein. Danach fragen beide regelmäßig den
// Spielstand ab ("Polling"). Das funktioniert auch in Schulnetzen, die
// WebSocket-Verbindungen blockieren.
//
// Gespeichert wird nur { code, token, seat } im localStorage dieses Browsers.
// Das Token ist der Ausweis für den eigenen Sitz – ohne es kann niemand
// für dich ziehen. Es wird kein Name und kein Chat übertragen.

const SUPABASE_URL = "https://rsshyrnohmiotwohspvw.supabase.co";
// Öffentlicher Schlüssel (wie auf den anderen Seiten). Er erlaubt nur,
// die Function aufzurufen – die Datenbank ist für Clients gesperrt.
const SUPABASE_KEY = "sb_publishable_olgYybAcmvNySIl_-xyknw_41MZ_XXR";
const ENDPOINT = SUPABASE_URL + "/functions/v1/chess_v2";
const SESSION_KEY = "fkg-schach-online";

// Frageabstände: häufiger, wenn der Gegner am Zug ist.
const POLL_OPPONENT = 1500;
const POLL_SELF = 4000;
const POLL_WAITING = 2000;
const POLL_HIDDEN = 12000;
const POLL_ERROR = 5000;

export const CLOCK_OPTIONS = [
  { seconds: 0, label: "Ohne Uhr" },
  { seconds: 300, label: "5 Minuten" },
  { seconds: 600, label: "10 Minuten" },
  { seconds: 900, label: "15 Minuten" }
];

export function loadSession() {
  try {
    const saved = JSON.parse(localStorage.getItem(SESSION_KEY) || "null");
    if (!saved || typeof saved !== "object") return null;
    if (!/^[A-HJ-NP-Z2-9]{6}$/.test(saved.code ?? "")) return null;
    if (!/^[0-9a-f]{48}$/.test(saved.token ?? "")) return null;
    if (saved.seat !== "w" && saved.seat !== "b") return null;
    return { code: saved.code, token: saved.token, seat: saved.seat };
  } catch {
    return null;
  }
}

function saveSession(session) {
  try {
    if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else localStorage.removeItem(SESSION_KEY);
  } catch {
    // Privat-Modus: dann gilt die Sitzung nur für diesen Tab.
  }
}

// Fehler, die eine Sitzung ungültig machen (Spiel weg, Token falsch).
function isFatal(status) {
  return status === 404 || status === 403 || status === 401 || status === 410;
}

/**
 * Erzeugt den Online-Client.
 * @param {object} hooks
 *   onState(state)   – neuer Spielstand vom Server
 *   onStatus(info)   – Verbindungsinfo: { kind, text }
 *   onLost(reason)   – Sitzung nicht mehr gültig
 */
export function createOnlineClient({ onState, onStatus, onLost }) {
  let session = loadSession();
  let state = null;
  let timer = null;
  let polling = false;
  let busy = false;
  let failures = 0;
  let destroyed = false;

  function status(kind, text) {
    onStatus?.({ kind, text });
  }

  async function call(action, extra = {}) {
    const payload = { action, ...extra };
    if (session && action !== "create" && action !== "join") {
      payload.code = session.code;
      payload.token = session.token;
    }
    let response;
    try {
      response = await fetch(ENDPOINT, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "apikey": SUPABASE_KEY,
          "Authorization": "Bearer " + SUPABASE_KEY
        },
        body: JSON.stringify(payload)
      });
    } catch {
      failures++;
      throw { network: true, message: "Keine Verbindung zum Server." };
    }

    let data = {};
    try {
      data = await response.json();
    } catch { /* leere Antwort */ }

    if (!response.ok) {
      const message = data?.error || "Der Server hat nicht geantwortet.";
      if (isFatal(response.status) && session && action !== "join") {
        const reason = response.status === 404
          ? "Dieses Spiel gibt es nicht mehr."
          : response.status === 410
          ? "Dieses Spiel ist beendet und wurde aufgeräumt."
          : "Deine Sitzung passt nicht mehr zu diesem Spiel.";
        clear();
        onLost?.(reason);
      }
      throw { status: response.status, message };
    }
    failures = 0;
    return data;
  }

  function adopt(data, seat) {
    if (data.token) {
      session = { code: data.state.code, token: data.token, seat: data.state.seat };
      saveSession(session);
    }
    state = data.state;
    if (seat && state.seat !== seat) {
      // Sollte nie passieren – Schutz gegen vertauschte Sitze.
      console.warn("Sitz stimmt nicht:", seat, state.seat);
    }
    onState?.(state);
    return state;
  }

  function nextDelay() {
    if (!state) return POLL_WAITING;
    if (state.status === "finished") return 0;
    if (typeof document !== "undefined" && document.hidden) return POLL_HIDDEN;
    if (failures > 0) return POLL_ERROR;
    if (state.status === "waiting") return POLL_WAITING;
    return state.turn === state.seat ? POLL_SELF : POLL_OPPONENT;
  }

  function schedule() {
    if (destroyed || !polling || !session) return;
    const delay = nextDelay();
    if (delay === 0) return;   // Spiel beendet – nichts mehr zu fragen
    clearTimeout(timer);
    timer = setTimeout(tick, delay);
  }

  async function tick() {
    if (destroyed || !polling || !session || busy) return;
    busy = true;
    try {
      const data = await call("state");
      state = data.state;
      onState?.(state);
      if (failures === 0) status("online", "");
    } catch (error) {
      if (error?.network) {
        status("offline", "Keine Verbindung – ich versuche es weiter.");
      } else if (error?.status) {
        status("error", error.message);
      }
    } finally {
      busy = false;
      schedule();
    }
  }

  function startPolling() {
    polling = true;
    clearTimeout(timer);
    schedule();
  }

  function stopPolling() {
    polling = false;
    clearTimeout(timer);
    timer = null;
  }

  function clear() {
    stopPolling();
    session = null;
    state = null;
    saveSession(null);
  }

  // Beim Neuladen der Seite sofort wieder sichtbar machen, was zuletzt lief.
  document.addEventListener?.("visibilitychange", () => {
    if (!document.hidden && polling && session) {
      clearTimeout(timer);
      timer = setTimeout(tick, 150);
    }
  });

  return {
    get session() { return session; },
    get state() { return state; },

    async create(clockSeconds, side = "w") {
      status("connecting", "Spiel wird angelegt …");
      const data = await call("create", { clock: clockSeconds, side });
      const result = adopt(data);
      status("online", "");
      startPolling();
      return result;
    },

    async join(code) {
      status("connecting", "Spiel wird gesucht …");
      const data = await call("join", { code });
      const result = adopt(data);
      status("online", "");
      startPolling();
      return result;
    },

    // Von der öffentlichen Lobby zugewiesenes Spiel übernehmen.
    // Der Lobby-Token ist selbst der Spiel-Token.
    async adoptMatched(code, token, seat) {
      status("connecting", "Gegner gefunden – Spiel wird geladen …");
      session = { code, token, seat };
      saveSession(session);
      return this.resume();
    },

    // Vorhandene Sitzung fortsetzen (nach Neuladen der Seite).
    async resume() {
      if (!session) return null;
      status("connecting", "Verbindung wird wiederhergestellt …");
      try {
        const data = await call("state");
        state = data.state;
        onState?.(state);
        status("online", "");
        startPolling();
        return state;
      } catch (error) {
        if (!error?.network) clear();
        throw error;
      }
    },

    async move({ from, to, promotion }) {
      if (!session || !state) throw { message: "Kein laufendes Spiel." };
      const data = await call("move", {
        from, to, promotion, version: state.version
      });
      const result = adopt(data);
      schedule();
      return result;
    },

    async resign() {
      const result = adopt(await call("resign"));
      stopPolling();
      return result;
    },

    async offerDraw() {
      const result = adopt(await call("offer-draw"));
      schedule();
      return result;
    },

    async acceptDraw() {
      const result = adopt(await call("accept-draw"));
      stopPolling();
      return result;
    },

    async declineDraw() {
      const result = adopt(await call("decline-draw"));
      schedule();
      return result;
    },

    // Verlässt das Spiel. Ein noch offenes Spiel wird dabei gelöscht.
    async leave() {
      const current = session;
      stopPolling();
      if (current) {
        try {
          await call("leave");
        } catch {
          // Auch wenn der Server nicht antwortet: lokal verlassen wir.
        }
      }
      clear();
    },

    // Sitzung lokal verwerfen, ohne den Server zu fragen.
    forget() { clear(); },

    stop() { stopPolling(); },

    destroy() {
      destroyed = true;
      stopPolling();
    }
  };
}

// Millisekunden als m:ss (bei unter 20 Sekunden mit Zehntel).
export function formatClock(ms) {
  const safe = Math.max(0, Math.round(ms));
  const totalSeconds = Math.floor(safe / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (safe < 20000) {
    const tenth = Math.floor((safe % 1000) / 100);
    return `${minutes}:${String(seconds).padStart(2, "0")}.${tenth}`;
  }
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}
