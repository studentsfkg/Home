// FKG Students – Schulzeit-Sperre für die Spiele
// Editierbare Grundeinstellung (auch über die Entwicklertools/„Untersuchen“ im Browser):
//   FKG_SCHULZEIT.start = "08:00";
//   FKG_SCHULZEIT.end = "13:00";
//   FKG_SCHULZEIT.days = [1, 2, 3, 4, 5]; // 1=Montag ... 5=Freitag (JS-Wochentage)
// Testen ohne die Systemuhr zu verstellen:
//   FKGSchulzeit.setOverride("2026-12-28T14:00:00"); // z. B. Montag 14:00
//   FKGSchulzeit.clearOverride();
// Ohne Override gilt die lokale Uhrzeit des jeweiligen Geräts.
(() => {
  "use strict";

  const FKG_SCHULZEIT = {
    enabled: true,
    start: "08:00",
    end: "13:00",
    days: [1, 2, 3, 4, 5] // Montag bis Freitag
  };

  let overrideDate = null;
  let overlay = null;
  let infoPanel = null;
  let nowEl = null;
  let ruleEl = null;
  let codeEl = null;
  let timer = null;
  let keyBlockActive = false;

  const DAY_NAMES = ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"];

  function parseTimeToMinutes(value) {
    const match = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(String(value || "").trim());
    if (!match) return null;
    return Number(match[1]) * 60 + Number(match[2]);
  }

  function now() {
    if (overrideDate) return new Date(overrideDate.getTime());
    return new Date();
  }

  function isLockedAt(date, cfg) {
    const config = cfg || FKG_SCHULZEIT;
    if (!config || config.enabled === false) return false;
    const d = date instanceof Date ? date : new Date(date);
    if (Number.isNaN(d.getTime())) return false;
    const days = Array.isArray(config.days) ? config.days : [];
    if (!days.includes(d.getDay())) return false;
    const start = parseTimeToMinutes(config.start);
    const end = parseTimeToMinutes(config.end);
    if (start === null || end === null || start >= end) return false;
    const minutes = d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60;
    return minutes >= start && minutes < end;
  }

  function formatDateTime(date) {
    const d = date instanceof Date ? date : new Date(date);
    const day = DAY_NAMES[d.getDay()] || "";
    const dd = String(d.getDate()).padStart(2, "0");
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const hh = String(d.getHours()).padStart(2, "0");
    const min = String(d.getMinutes()).padStart(2, "0");
    return `${day}, ${dd}.${mm}. ${hh}:${min} Uhr`;
  }

  function ruleText(cfg) {
    const config = cfg || FKG_SCHULZEIT;
    const days = (Array.isArray(config.days) ? config.days : [])
      .map((day) => DAY_NAMES[day] || String(day))
      .join(", ");
    return `${days}: ${config.start}–${config.end} Uhr`;
  }

  function editorSnippet() {
    return [
      `FKG_SCHULZEIT.start = "${FKG_SCHULZEIT.start}";`,
      `FKG_SCHULZEIT.end = "${FKG_SCHULZEIT.end}";`,
      "FKGSchulzeit.setOverride(\"2026-12-28T14:00:00\"); // Testzeit",
      "FKGSchulzeit.clearOverride(); // wieder echte Gerätezeit",
      "FKGSchulzeit.refresh(); // Sperre neu prüfen"
    ].join("\n");
  }

  function setOverride(value) {
    if (value === null || value === undefined || value === "") {
      overrideDate = null;
    } else {
      const d = value instanceof Date ? new Date(value.getTime()) : new Date(value);
      overrideDate = Number.isNaN(d.getTime()) ? null : d;
    }
    evaluate();
    return overrideDate ? new Date(overrideDate.getTime()) : null;
  }

  function clearOverride() {
    return setOverride(null);
  }

  function blockGameKeys(event) {
    // Entwicklertools etc. nicht blockieren (modified keys durchlassen).
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    // Tastatur-Navigation und die Buttons auf der Sperrkarte selbst freigeben.
    if (event.key === "Tab") return;
    const target = event.target;
    if (target && typeof target.closest === "function" && target.closest(".fkg-schulzeit-overlay")) return;
    event.preventDefault();
    event.stopPropagation();
  }

  function setKeyBlock(active) {
    if (typeof document === "undefined") return;
    if (active && !keyBlockActive) {
      document.addEventListener("keydown", blockGameKeys, true);
      keyBlockActive = true;
    } else if (!active && keyBlockActive) {
      document.removeEventListener("keydown", blockGameKeys, true);
      keyBlockActive = false;
    }
  }

  function injectStyles() {
    if (typeof document === "undefined" || document.getElementById("fkg-schulzeit-style")) return;
    const style = document.createElement("style");
    style.id = "fkg-schulzeit-style";
    style.textContent = `
      .fkg-schulzeit-overlay{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(8,12,20,.72);backdrop-filter:blur(8px);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
      .fkg-schulzeit-card{width:min(480px,100%);background:#fff;color:#1d1d1f;border-radius:22px;padding:28px;box-shadow:0 24px 70px rgba(0,0,0,.35)}
      .fkg-schulzeit-card h1{font-size:26px;line-height:1.15;margin:0 0 10px;letter-spacing:-.02em}
      .fkg-schulzeit-card p{font-size:16px;line-height:1.5;margin:0;color:#3a3a3c}
      .fkg-schulzeit-card .fkg-schulzeit-now{margin-top:14px;font-size:14px;color:#6e6e73}
      .fkg-schulzeit-actions{display:flex;flex-wrap:wrap;gap:10px;margin-top:20px}
      .fkg-schulzeit-btn{appearance:none;border:0;border-radius:999px;padding:10px 16px;font-size:15px;font-weight:650;cursor:pointer;background:#0071e3;color:#fff}
      .fkg-schulzeit-btn.secondary{background:#eef2f7;color:#1d1d1f}
      .fkg-schulzeit-btn:focus-visible{outline:3px solid rgba(0,113,227,.45);outline-offset:3px}
      .fkg-schulzeit-info{margin-top:16px;border:1px solid #e5e5ea;border-radius:16px;padding:14px;background:#f8f9fb;font-size:14px;line-height:1.5}
      .fkg-schulzeit-info[hidden]{display:none}
      .fkg-schulzeit-info code{display:block;white-space:pre-wrap;margin-top:10px;padding:10px;border-radius:10px;background:#111827;color:#e5e7eb;font-size:12.5px;line-height:1.45;overflow-x:auto}
      html.fkg-schulzeit-gesperrt,html.fkg-schulzeit-gesperrt body{overflow:hidden}
      @media (prefers-color-scheme:dark){
        .fkg-schulzeit-card{background:#1d1d1f;color:#f5f5f7}
        .fkg-schulzeit-card p{color:#d1d1d6}
        .fkg-schulzeit-card .fkg-schulzeit-now{color:#aeaeb2}
        .fkg-schulzeit-btn.secondary{background:#2c2c2e;color:#f5f5f7}
        .fkg-schulzeit-info{border-color:#38383a;background:#2c2c2e}
      }
    `;
    document.head.appendChild(style);
  }

  function ensureOverlay() {
    if (overlay || typeof document === "undefined" || !document.body) return overlay;
    injectStyles();

    overlay = document.createElement("div");
    overlay.className = "fkg-schulzeit-overlay";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-labelledby", "fkg-schulzeit-title");

    const card = document.createElement("div");
    card.className = "fkg-schulzeit-card";

    const title = document.createElement("h1");
    title.id = "fkg-schulzeit-title";
    title.textContent = "Spiele sind gerade gesperrt";

    const text = document.createElement("p");
    text.textContent = "Die Spiele sind während der Schulzeit nicht verfügbar. Bitte komm in der Pause oder nach der Schule wieder.";

    nowEl = document.createElement("p");
    nowEl.className = "fkg-schulzeit-now";

    ruleEl = document.createElement("p");
    ruleEl.className = "fkg-schulzeit-now";

    const actions = document.createElement("div");
    actions.className = "fkg-schulzeit-actions";

    const infoBtn = document.createElement("button");
    infoBtn.type = "button";
    infoBtn.className = "fkg-schulzeit-btn secondary";
    infoBtn.textContent = "Info";
    infoBtn.setAttribute("aria-expanded", "false");
    infoBtn.setAttribute("aria-controls", "fkg-schulzeit-info");

    const refreshBtn = document.createElement("button");
    refreshBtn.type = "button";
    refreshBtn.className = "fkg-schulzeit-btn";
    refreshBtn.textContent = "Erneut prüfen";

    infoPanel = document.createElement("div");
    infoPanel.className = "fkg-schulzeit-info";
    infoPanel.id = "fkg-schulzeit-info";
    infoPanel.hidden = true;

    const infoText = document.createElement("div");
    infoText.textContent = "Die Sperre richtet sich nach der Uhrzeit auf diesem Gerät. Im Quellcode/Entwicklertools kannst du die Zeiten oben in assets/schulzeit.js oder direkt hier in der Konsole anpassen:";

    codeEl = document.createElement("code");
    codeEl.textContent = editorSnippet();

    infoBtn.addEventListener("click", () => {
      if (!infoPanel) return;
      infoPanel.hidden = !infoPanel.hidden;
      infoBtn.setAttribute("aria-expanded", String(!infoPanel.hidden));
      refreshInfoTexts();
    });
    refreshBtn.addEventListener("click", () => evaluate());

    infoPanel.appendChild(infoText);
    infoPanel.appendChild(codeEl);
    actions.appendChild(infoBtn);
    actions.appendChild(refreshBtn);
    card.appendChild(title);
    card.appendChild(text);
    card.appendChild(nowEl);
    card.appendChild(ruleEl);
    card.appendChild(actions);
    card.appendChild(infoPanel);
    overlay.appendChild(card);
    document.body.appendChild(overlay);
    refreshInfoTexts();
    return overlay;
  }

  function refreshInfoTexts() {
    const current = now();
    if (nowEl) nowEl.textContent = `Erkannte Gerätezeit: ${formatDateTime(current)}`;
    if (ruleEl) ruleEl.textContent = `Gesperrt: ${ruleText()}`;
    if (codeEl) codeEl.textContent = editorSnippet();
  }

  function removeOverlay() {
    if (overlay && overlay.parentNode) overlay.parentNode.removeChild(overlay);
    overlay = null;
    infoPanel = null;
    nowEl = null;
    ruleEl = null;
    codeEl = null;
    if (typeof document !== "undefined") document.documentElement.classList.remove("fkg-schulzeit-gesperrt");
    setKeyBlock(false);
  }

  function evaluate() {
    if (typeof document === "undefined" || !document.body) return isLockedAt(now());
    const locked = isLockedAt(now());
    if (locked) {
      ensureOverlay();
      document.documentElement.classList.add("fkg-schulzeit-gesperrt");
      setKeyBlock(true);
      refreshInfoTexts();
    } else {
      removeOverlay();
    }
    return locked;
  }

  function init() {
    injectStyles();
    evaluate();
    if (!timer && typeof window !== "undefined") {
      timer = window.setInterval(evaluate, 20000);
    }
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", () => {
        if (!document.hidden) evaluate();
      });
    }
  }

  const api = {
    config: FKG_SCHULZEIT,
    now,
    formatDateTime,
    ruleText,
    isLockedAt,
    isLocked: () => isLockedAt(now()),
    setOverride,
    clearOverride,
    getOverride: () => (overrideDate ? new Date(overrideDate.getTime()) : null),
    refresh: evaluate,
    evaluate
  };

  if (typeof window !== "undefined") {
    window.FKG_SCHULZEIT = FKG_SCHULZEIT;
    window.FKGSchulzeit = api;
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", init, { once: true });
    } else {
      init();
    }
  }
})();
