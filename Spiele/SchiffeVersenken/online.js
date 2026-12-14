// Online-Client für Schiffe versenken zu zweit über einen 6-stelligen Code.
//
// Gleiches Muster wie beim Schach-Online-Modus: Die eigentliche Spiellogik
// liegt komplett im Supabase-Edge-Funktion `schiffe_v1`. Der Browser merkt
// sich nur das Sitz-Token und holt per Polling den Spielstand.
//
// Aktionen: create / join / place / state / fire / resign / leave
// Polling:  1,5 s wenn man dran ist, 4 s sonst, 12 s im Hintergrund.

export const ENDPOINT = "https://rsshyrnohmiotwohspvw.supabase.co/functions/v1/schiffe_v1";
export const SUPABASE_KEY = "sb_publishable_olgYybAcmvNySIl_-xyknw_41MZ_XXR";
export const STORAGE_KEY = "fkg-schiffe-online";

const POLL_ACTIVE = 1500;
const POLL_WAITING = 4000;
const POLL_BACKGROUND = 12000;
const POLL_MIN = 2000;
const POLL_ONLINE_MS = 8000;

function uuid() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, c => {
    const r = Math.random() * 16 | 0;
    return (c === "x" ? r : (r & 3) | 8).toString(16);
  });
}

export class ConnectionStatus {
  constructor() {
    this.value = "unknown";
    this.lastChange = Date.now();
    this.lastSeen = Date.now();
    this.listeners = new Set();
    this.online = typeof navigator === "undefined" || navigator.onLine !== false;
    if (typeof window !== "undefined") {
      window.addEventListener("online", () => this.setOnline(true));
      window.addEventListener("offline", () => this.setOnline(false));
    }
  }

  set(value) {
    if (value === "unknown") {
      if (Date.now() - this.lastChange < POLL_MIN) return;
      if (this.value === "offline" && Date.now() - this.lastChange < POLL_MIN) return;
    }
    if (this.value === value) return;
    this.value = value;
    this.lastChange = Date.now();
    this.emit();
  }

  setOnline(online) {
    this.online = online;
    if (!online) this.set("offline");
    else if (this.value === "offline") this.set("unknown");
  }

  noteSeen() {
    this.lastSeen = Date.now();
  }

  snapshot() {
    return { value: this.value, online: this.online, lastSeen: this.lastSeen };
  }

  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  emit() {
    const snapshot = this.snapshot();
    for (const listener of this.listeners) listener(snapshot);
  }
}

export class OnlineSession {
  constructor(storageKey = STORAGE_KEY) {
    this.storageKey = storageKey;
    this.code = null;
    this.token = null;
    this.seat = null;
    this.onStateChange = null;
    this.onFatal = null;
    this.pollTimer = null;
    this.destroyed = false;
    this.fetching = false;
    this.lastVersion = -1;
    this.connection = new ConnectionStatus();
  }

  static async load(storageKey = STORAGE_KEY) {
    const session = new OnlineSession(storageKey);
    await session.restore();
    return session;
  }

  async restore() {
    if (typeof localStorage === "undefined") return;
    const raw = localStorage.getItem(this.storageKey);
    if (!raw) return;
    try {
      const saved = JSON.parse(raw);
      if (saved?.code && saved?.token && (saved.seat === "a" || saved.seat === "b")) {
        this.code = saved.code;
        this.token = saved.token;
        this.seat = saved.seat;
      }
    } catch {
      localStorage.removeItem(this.storageKey);
    }
  }

  save() {
    if (typeof localStorage === "undefined") return;
    if (!this.code || !this.token || !this.seat) {
      localStorage.removeItem(this.storageKey);
      return;
    }
    localStorage.setItem(this.storageKey, JSON.stringify({
      code: this.code,
      token: this.token,
      seat: this.seat,
      game: "schiffe",
    }));
  }

  active() {
    return Boolean(this.code && this.token && this.seat);
  }

  async request(action, extra = {}) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch(ENDPOINT, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "apikey": SUPABASE_KEY,
          "Authorization": `Bearer ${SUPABASE_KEY}`,
        },
        body: JSON.stringify({
          action,
          ...(this.code ? { code: this.code } : {}),
          ...(this.token ? { token: this.token } : {}),
          ...extra,
        }),
        signal: controller.signal,
      });
      let data = null;
      try {
        data = await response.json();
      } catch {
        data = null;
      }
      if (!response.ok) {
        return { ok: false, error: data?.error || "Verbindung fehlgeschlagen.", status: response.status };
      }
      return { ok: true, ...(data ?? {}) };
    } catch {
      return { ok: false, error: "Verbindung unterbrochen.", status: 0 };
    } finally {
      clearTimeout(timeout);
    }
  }

  async create() {
    const result = await this.request("create", { nonce: uuid() });
    if (!result.ok) return result;
    this.code = result.state.code;
    this.token = result.token;
    this.seat = "a";
    this.lastVersion = -1;
    this.save();
    this.emit(result.state);
    return { ok: true, state: result.state };
  }

  async join(rawCode) {
    const result = await this.request("join", { code: String(rawCode || "").trim().toUpperCase() });
    if (!result.ok) return result;
    this.code = result.state.code;
    this.token = result.token;
    this.seat = "b";
    this.lastVersion = -1;
    this.save();
    this.emit(result.state);
    return { ok: true, state: result.state };
  }

  // Von der öffentlichen Lobby zugewiesenes Spiel übernehmen.
  // Der Lobby-Token ist selbst der Spiel-Token.
  async adoptMatched(code, token, seat) {
    this.code = code;
    this.token = token;
    this.seat = seat;
    this.lastVersion = -1;
    this.save();
    const state = await this.pollOnce();
    void this.startPolling();
    return state;
  }

  async place(ships) {
    const result = await this.request("place", { ships });
    if (!result.ok) return result;
    this.emit(result.state);
    return result;
  }

  async fire(x, y) {
    const result = await this.request("fire", { x, y });
    if (!result.ok) return result;
    this.emit(result.state);
    return result;
  }

  async resign() {
    const result = await this.request("resign");
    if (!result.ok) return result;
    this.emit(result.state);
    return result;
  }

  leave() {
    if (this.active()) {
      void this.request("leave");
    }
    this.clear();
  }

  clear() {
    this.code = null;
    this.token = null;
    this.seat = null;
    this.lastVersion = -1;
    this.save();
    this.stopPolling();
    if (!this.destroyed) this.emit(null);
  }

  emit(state) {
    if (typeof this.onStateChange === "function") this.onStateChange(state);
  }

  handleState(result) {
    if (!result.ok) {
      if (result.status === 404 || result.status === 403 || result.status === 410) {
        const message = result.status === 403
          ? "Deine Sitzung passt nicht zu diesem Spiel."
          : "Das Spiel gibt es nicht mehr.";
        this.clear();
        if (typeof this.onFatal === "function") this.onFatal(message);
      } else {
        this.connection.set("offline");
      }
      return;
    }
    this.connection.set("online");
    this.connection.noteSeen();
    if (result.state?.code && result.state.code !== this.code) {
      this.code = result.state.code;
      this.save();
    }
    if (result.state?.version !== this.lastVersion) {
      this.lastVersion = result.state?.version ?? this.lastVersion;
      this.emit(result.state);
    }
  }

  delayFor(state) {
    if (typeof document !== "undefined" && document.visibilityState === "hidden") return POLL_BACKGROUND;
    if (!state) return POLL_WAITING;
    if (state.status === "waiting" || state.status === "placing") return POLL_WAITING;
    if (state.status === "finished") return POLL_BACKGROUND;
    return state.turn === this.seat ? POLL_ACTIVE : POLL_WAITING;
  }

  async pollOnce() {
    if (this.fetching || this.destroyed || !this.active()) return null;
    this.fetching = true;
    try {
      const result = await this.request("state");
      this.handleState(result);
      return result.ok ? result.state : null;
    } finally {
      this.fetching = false;
    }
  }

  async startPolling() {
    if (this.pollTimer || this.destroyed || !this.active()) return;
    const tick = async () => {
      this.pollTimer = null;
      if (this.destroyed) return;
      const state = await this.pollOnce();
      if (this.destroyed) return;
      const base = this.delayFor(state);
      const delay = this.connection.value === "offline"
        ? Math.max(POLL_ONLINE_MS, base)
        : base;
      this.pollTimer = setTimeout(tick, delay);
    };
    await tick();
  }

  stopPolling() {
    if (this.pollTimer) {
      clearTimeout(this.pollTimer);
      this.pollTimer = null;
    }
  }

  destroy() {
    this.destroyed = true;
    this.stopPolling();
    this.onStateChange = null;
    this.onFatal = null;
  }
}
