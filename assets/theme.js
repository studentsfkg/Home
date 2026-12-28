
(() => {
  "use strict";

  const STORAGE_KEY = "fkgStudentsTheme";

  const defaults = {
    colorMode: "light",
    accent: "#0071e3",
    background: "default",
    style: "modern",
    fontSize: "normal",
    animations: true
  };

  const presets = [
    "#0071e3",
    "#34c759",
    "#ff9500",
    "#ff3b30",
    "#af52de",
    "#5856d6",
    "#ff2d55",
    "#8e8e93"
  ];

  function loadSettings() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
      const merged = { ...defaults, ...(saved || {}) };
      // Einmalige Vereinheitlichung (Version 5) – Wunsch des Seitenbetreibers:
      // „Farbunterschied ist doof, alle Geräte sollen gleich aussehen.“
      // ALLE vor diesem Stand gespeicherten Einstellungen – unabhängig von
      // ihrer Versionsnummer – werden einmalig auf hell + #0071E3 gesetzt.
      // Hintergrund: Browser stellen beim Zurück-Navigieren alte Formularwerte
      // wieder her; die Einstellungen-Seite hat dadurch alte Akzentfarben
      // mitsamt damaliger Versionsnummer zurückgespeichert (behoben 12/2026).
      // Erst Wahlen, die DANACH in den Einstellungen getroffen werden
      // (gespeichert mit designVersion 5), bleiben dauerhaft erhalten.
      if (saved && saved.designVersion !== 5) {
        merged.accent = defaults.accent;
        merged.colorMode = "light";
        merged.designVersion = 5;
        // Ergebnis gleich zurückspeichern: Die Migration läuft damit echt nur
        // einmal, und der alte Akzent/dunkel-Eintrag ist endgültig ersetzt.
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(merged)); } catch { /* ignorieren */ }
      }
      return merged;
    } catch {
      return { ...defaults };
    }
  }

  function saveSettings(settings) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    applySettings(settings);
  }

  // Mischt eine Hex-Farbe Richtung Weiß/Schwarz – für abgeleitete Akzenttöne.
  function mixHex(hex, target, amount) {
    const h = String(hex || "").replace(/^#/, "");
    const t = String(target || "#000000").replace(/^#/, "");
    if (!/^[0-9a-f]{6}$/i.test(h) || !/^[0-9a-f]{6}$/i.test(t)) return hex;
    const parts = [0, 2, 4].map(i => {
      const a = parseInt(h.slice(i, i + 2), 16);
      const b = parseInt(t.slice(i, i + 2), 16);
      return Math.round(a + (b - a) * amount).toString(16).padStart(2, "0");
    });
    return "#" + parts.join("");
  }

  function applySettings(settings = loadSettings()) {
    const root = document.documentElement;

    const dark =
      settings.colorMode === "dark" ||
      (
        settings.colorMode === "system" &&
        window.matchMedia("(prefers-color-scheme: dark)").matches
      );

    const accent = /^#[0-9a-f]{6}$/i.test(settings.accent)
      ? settings.accent
      : defaults.accent;

    const backgrounds = {
      default: dark ? "#000000" : "#ffffff",
      midnight: dark ? "#0d0d0f" : "#f5f5f7",
      soft: dark ? "#1c1c1e" : "#fbfbfd",
      ocean: dark ? "#0b1b26" : "#f2f6fa"
    };

    const background =
      backgrounds[settings.background] || backgrounds.default;

    const palette = dark
      ? {
          bg: background,
          panel: "#1d1d1f",
          panel2: "#2c2c2e",
          text: "#f5f5f7",
          muted: "#98989d",
          border: "rgba(255,255,255,.14)"
        }
      : {
          bg: background,
          panel: "#ffffff",
          panel2: "#f5f5f7",
          text: "#1d1d1f",
          muted: "#6e6e73",
          border: "rgba(0,0,0,.1)"
        };

    const fontSizes = {
      small: "14px",
      normal: "16px",
      large: "18px",
      extra: "20px"
    };

    root.dataset.theme = dark ? "dark" : "light";
    root.dataset.style = settings.style;
    root.dataset.background = settings.background;
    root.dataset.fontSize = settings.fontSize;
    root.dataset.animations = settings.animations ? "on" : "off";

    root.style.colorScheme = dark ? "dark" : "light";

    // Zentrale Variablen für ALLE Seiten
    root.style.setProperty("--user-accent", accent);
    root.style.setProperty("--user-background", background);
    root.style.setProperty(
      "--user-font-size",
      fontSizes[settings.fontSize] || fontSizes.normal
    );

    root.style.setProperty("--bg", palette.bg);
    root.style.setProperty("--panel", palette.panel);
    root.style.setProperty("--panel2", palette.panel2);
    root.style.setProperty("--panel-2", palette.panel2);
    root.style.setProperty("--text", palette.text);
    root.style.setProperty("--muted", palette.muted);
    root.style.setProperty("--border", palette.border);

    // Unterschiedliche Namen für Akzentfarben vereinheitlichen
    root.style.setProperty("--accent", accent);
    root.style.setProperty("--accent-strong", mixHex(accent, dark ? "#ffffff" : "#000000", dark ? 0.14 : 0.18));
    root.style.setProperty("--blue", accent);
    root.style.setProperty("--blue-strong", accent);
    root.style.setProperty("--green", "#34c759");
    root.style.setProperty("--red", "#ff3b30");
    root.style.setProperty("--danger", "#ff3b30");
    root.style.setProperty("--yellow", "#ff9f0a");

    let styleElement = document.getElementById("fkg-theme-overrides");

    if (!styleElement) {
      styleElement = document.createElement("style");
      styleElement.id = "fkg-theme-overrides";
      document.head.appendChild(styleElement);
    }

    styleElement.textContent = `
      /* GRUNDLAGEN */

      html {
        background: var(--bg) !important;
        color-scheme: ${dark ? "dark" : "light"};
      }

      body {
        background-color: var(--bg) !important;
        color: var(--text) !important;
        font-size: var(--user-font-size) !important;
      }

      a, button {
        -webkit-tap-highlight-color: transparent;
      }

      /* SEITENBEREICHE */

      header,
      nav,
      footer {
        color: var(--text);
      }

      [data-theme="light"] header,
      [data-theme="light"] .site-header {
        background: color-mix(in srgb, var(--bg) 72%, transparent) !important;
        color: var(--text) !important;
        border-color: var(--border) !important;
      }

      [data-theme="light"] footer,
      [data-theme="light"] .footer {
        background: var(--band) !important;
        color: var(--text) !important;
        border-color: var(--border) !important;
      }

      /* TYPISCHE KARTEN UND INHALTSFLÄCHEN */

      .panel,
      .item,
      .admin-item,
      .card,
      .login-panel,
      .login-box,
      .message-card,
      .project-card,
      .hero-aside {
        border-color: var(--border);
      }

      [data-theme="light"] .item,
      [data-theme="light"] .admin-item,
      [data-theme="light"] .card,
      [data-theme="light"] .panel,
      [data-theme="light"] .login-panel,
      [data-theme="light"] .login-box,
      [data-theme="light"] .message-card,
      [data-theme="light"] .project-card,
      [data-theme="light"] .hero-aside {
        background: var(--panel2) !important;
        color: var(--text) !important;
        border-color: var(--border) !important;
      }

      [data-theme="light"] main > section:nth-of-type(even) .card,
      [data-theme="light"] main > section:nth-of-type(even) .panel,
      [data-theme="light"] main > section:nth-of-type(even) .project-card,
      [data-theme="light"] main > section:nth-of-type(even) .hero-aside {
        background: var(--panel) !important;
      }

      /* TEXTFARBEN */

      [data-theme="light"] h1,
      [data-theme="light"] h2,
      [data-theme="light"] h3,
      [data-theme="light"] h4,
      [data-theme="light"] label,
      [data-theme="light"] strong,
      [data-theme="light"] .logo,
      [data-theme="light"] .brand {
        color: var(--text);
      }

      [data-theme="light"] p,
      [data-theme="light"] li {
        color: var(--muted);
      }

      [data-theme="light"] .small,
      [data-theme="light"] .muted,
      [data-theme="light"] .item-date,
      [data-theme="light"] .header-small {
        color: var(--muted);
      }

      /* FORMULARE */

      input,
      textarea,
      select {
        accent-color: var(--user-accent);
      }
/* BUTTONS AUF DEN STREITSCHLICHTER-SEITEN */
.primary-button,
button.primary {
  background: var(--user-accent) !important;
  color: #ffffff !important;
}

.primary-button:hover,
button.primary:hover:not(:disabled) {
  filter: brightness(1.08);
}
      [data-theme="light"] input,
      [data-theme="light"] textarea,
      [data-theme="light"] select {
        background: var(--panel2) !important;
        color: var(--text) !important;
        border-color: var(--border) !important;
      }

      /* AKZENTFARBEN */

      .logo span,
      .brand span,
      .section-kicker,
      .fkg-sidebar-logo span {
        color: var(--user-accent) !important;
      }

      button,
      .button-primary,
      .preview-button {
        accent-color: var(--user-accent);
      }

      /* STARTSEITE */

      [data-theme="light"] .hero-panel {
        background: var(--panel2) !important;
        color: var(--text) !important;
      }

      [data-theme="light"] .hero-copy p,
      [data-theme="light"] .hero-aside h2,
      [data-theme="light"] .quick-link {
        color: var(--text) !important;
      }

      [data-theme="light"] .project-card p,
      [data-theme="light"] .section-head p,
      [data-theme="light"] .footer-note {
        color: var(--muted) !important;
      }

      /* STIL: MINIMAL */

      [data-style="minimal"] .panel,
      [data-style="minimal"] .item,
      [data-style="minimal"] .admin-item,
      [data-style="minimal"] .card,
      [data-style="minimal"] .project-card,
      [data-style="minimal"] .hero-panel,
      [data-style="minimal"] .hero-aside {
        box-shadow: none !important;
        border-radius: 8px !important;
      }

      /* STIL: GLASS */

      [data-style="glass"] .panel,
      [data-style="glass"] .item,
      [data-style="glass"] .admin-item,
      [data-style="glass"] .card,
      [data-style="glass"] .project-card,
      [data-style="glass"] .hero-aside {
        backdrop-filter: blur(18px);
        -webkit-backdrop-filter: blur(18px);
      }

      /* STIL: MODERN */

      [data-style="modern"] .panel,
      [data-style="modern"] .item,
      [data-style="modern"] .admin-item,
      [data-style="modern"] .card,
      [data-style="modern"] .project-card,
      [data-style="modern"] .hero-aside {
        border-radius: 24px;
      }

      /* SCHRIFTGRÖSSE */

      [data-font-size="small"] body {
        font-size: 14px !important;
      }

      [data-font-size="normal"] body {
        font-size: 16px !important;
      }

      [data-font-size="large"] body {
        font-size: 18px !important;
      }

      [data-font-size="extra"] body {
        font-size: 20px !important;
      }

      /* ANIMATIONEN */

      [data-animations="off"] *,
      [data-animations="off"] *::before,
      [data-animations="off"] *::after {
        animation: none !important;
        transition: none !important;
        scroll-behavior: auto !important;
      }

      /* FOKUS */

      a:focus-visible,
      button:focus-visible,
      input:focus-visible,
      select:focus-visible,
      textarea:focus-visible {
        outline: 2px solid var(--user-accent) !important;
        outline-offset: 4px;
      }
    `;

    const themeColor = document.querySelector(
      'meta[name="theme-color"]'
    );

    if (themeColor) {
      themeColor.content = background;
    }
  }

  function resetSettings() {
    saveSettings({ ...defaults });
  }

  window.FKGTheme = {
    defaults,
    presets,
    loadSettings,
    saveSettings,
    applySettings,
    resetSettings
  };

  applySettings();

  const darkModeQuery = window.matchMedia("(prefers-color-scheme: dark)");
  const onDarkModeChange = () => {
    if (loadSettings().colorMode === "system") {
      applySettings();
    }
  };
  if (typeof darkModeQuery.addEventListener === "function") {
    darkModeQuery.addEventListener("change", onDarkModeChange);
  } else if (typeof darkModeQuery.addListener === "function") {
    // Ältere Safari-Versionen kennen nur addListener.
    darkModeQuery.addListener(onDarkModeChange);
  }

  // ---------- Schnee auf allen Seiten ----------
  const SNOW_KEY = "fkg-snow";
  let snowCanvas = null;
  let snowRaf = null;
  let snowResizeHandler = null;

  function isSnowEnabled() {
    try {
      return localStorage.getItem(SNOW_KEY) !== "off";
    } catch {
      return true;
    }
  }

  function stopSnow() {
    if (snowResizeHandler) {
      window.removeEventListener("resize", snowResizeHandler);
      snowResizeHandler = null;
    }
    if (snowRaf) {
      cancelAnimationFrame(snowRaf);
      snowRaf = null;
    }
    if (snowCanvas && snowCanvas.parentNode) {
      snowCanvas.parentNode.removeChild(snowCanvas);
    }
    snowCanvas = null;
  }

  function startSnow() {
    if (snowCanvas || !document.body) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const canvas = document.createElement("canvas");
    canvas.id = "fkg-snow-canvas";
    canvas.setAttribute("aria-hidden", "true");
    canvas.style.cssText =
      "position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:950;";
    document.body.appendChild(canvas);
    snowCanvas = canvas;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      // Kein Canvas verfügbar (z. B. gesperrte Grafik) – Effekt überspringen.
      snowCanvas = null;
      canvas.remove();
      return;
    }
    let w = (canvas.width = window.innerWidth);
    let h = (canvas.height = window.innerHeight);

    const count = Math.min(70, Math.max(30, Math.floor(w / 22)));
    const flakes = Array.from({ length: count }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      r: 1.2 + Math.random() * 2.4,
      vy: 0.45 + Math.random() * 0.9,
      vx: (Math.random() - 0.5) * 0.4,
      a: 0.35 + Math.random() * 0.45
    }));

    snowResizeHandler = function onResize() {
      if (!snowCanvas) return;
      w = snowCanvas.width = window.innerWidth;
      h = snowCanvas.height = window.innerHeight;
    };
    window.addEventListener("resize", snowResizeHandler);

    function tick() {
      if (!snowCanvas) {
        if (snowResizeHandler) {
          window.removeEventListener("resize", snowResizeHandler);
          snowResizeHandler = null;
        }
        return;
      }
      ctx.clearRect(0, 0, w, h);
      const isLight = document.documentElement.dataset.theme === "light";
      for (const f of flakes) {
        f.y += f.vy;
        f.x += f.vx + Math.sin(f.y * 0.015) * 0.25;
        if (f.y > h + 4) {
          f.y = -4;
          f.x = Math.random() * w;
        }
        if (f.x > w + 4) f.x = -4;
        if (f.x < -4) f.x = w + 4;

        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = isLight
          ? `rgba(120, 155, 220, ${f.a})`
          : `rgba(255, 255, 255, ${f.a})`;
        ctx.fill();
      }
      snowRaf = requestAnimationFrame(tick);
    }
    snowRaf = requestAnimationFrame(tick);
  }

  function setSnowEnabled(enabled) {
    try {
      localStorage.setItem(SNOW_KEY, enabled ? "on" : "off");
    } catch {
      // ignorieren
    }
    if (enabled) startSnow();
    else stopSnow();
  }

  window.FKGSnow = {
    isEnabled: isSnowEnabled,
    setEnabled: setSnowEnabled
  };

  if (isSnowEnabled()) {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", startSnow);
    } else {
      startSnow();
    }
  }
})();
