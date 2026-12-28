(() => {
  "use strict";

  // FKG STUDENTS – APP-INSTALLATION
  // Der Browser meldet sich, wenn die Seite als App installiert werden kann.
  // Wir merken uns das Angebot und zeigen erst dann den Install-Button.
  let deferredInstallPrompt = null;

  function fkgIsStandalone() {
    return (
      (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) ||
      window.navigator.standalone === true
    );
  }

  function fkgIsIos() {
    const ua = window.navigator.userAgent || "";
    const iDevice = /iphone|ipad|ipod/i.test(ua);
    const iPadOs = window.navigator.platform === "MacIntel" && window.navigator.maxTouchPoints > 1;
    return (iDevice || iPadOs) && !window.MSStream;
  }

  function fkgIsAndroid() {
    return /android/i.test(window.navigator.userAgent || "");
  }

  function updateInstallBox() {
    const box = document.querySelector(".fkg-sidebar-install");
    if (box) {
      // Nur zeigen, wenn eine Installation möglich ist (Prompt oder iOS-Hinweis)
      // und die App nicht schon läuft/installiert ist.
      box.hidden = fkgIsStandalone() || !(deferredInstallPrompt || fkgIsIos());
    }
    // Andere Seiten (z. B. /Installation/) können auf Änderungen reagieren.
    window.dispatchEvent(new CustomEvent("fkg-install-change"));
  }

  // Gemeinsame Install-API für Sidebar und Anleitungsseite.
  window.FKGInstall = {
    isStandalone: fkgIsStandalone,
    isIos: fkgIsIos,
    isAndroid: fkgIsAndroid,
    canPrompt: () => !!deferredInstallPrompt,
    async prompt() {
      if (!deferredInstallPrompt) return null;
      const promptEvent = deferredInstallPrompt;
      deferredInstallPrompt = null;
      try {
        promptEvent.prompt();
        const choice = await promptEvent.userChoice;
        updateInstallBox();
        return choice ? choice.outcome : null;
      } catch (error) {
        console.error("FKG Students: Installation nicht möglich.", error);
        updateInstallBox();
        return null;
      }
    }
  };

  window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();
    deferredInstallPrompt = event;
    updateInstallBox();
  });

  window.addEventListener("appinstalled", () => {
    deferredInstallPrompt = null;
    updateInstallBox();
  });

  // FKG STUDENTS – PWA-EINRICHTUNG
  if (!document.querySelector('link[rel="manifest"]')) {
    const manifest = document.createElement("link");
    manifest.rel = "manifest";
    manifest.href = "/manifest.webmanifest";
    document.head.appendChild(manifest);
  }

  const appleMetaTags = [
    { name: "apple-mobile-web-app-capable", content: "yes" },
    { name: "apple-mobile-web-app-status-bar-style", content: "black-translucent" },
    { name: "apple-mobile-web-app-title", content: "FKG Students" }
  ];

  appleMetaTags.forEach(item => {
    let meta = document.querySelector(`meta[name="${item.name}"]`);
    if (!meta) {
      meta = document.createElement("meta");
      meta.name = item.name;
      document.head.appendChild(meta);
    }
    meta.content = item.content;
  });

  if (!document.querySelector('link[rel="apple-touch-icon"]')) {
    const appleIcon = document.createElement("link");
    appleIcon.rel = "apple-touch-icon";
    appleIcon.href = "/assets/apple-touch-icon.png";
    document.head.appendChild(appleIcon);
  }

  if (!document.querySelector('meta[name="theme-color"]')) {
    const themeColor = document.createElement("meta");
    themeColor.name = "theme-color";
    themeColor.content = "#ffffff";
    document.head.appendChild(themeColor);
  }

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/sw.js").catch(error => {
        console.error("FKG Students: Service Worker konnte nicht registriert werden.", error);
      });
    });
  }

  if (!document.querySelector('script[src*="theme.js"]')) {
    const themeScript = document.createElement("script");
    themeScript.src = "/assets/theme.js";
    themeScript.dataset.fkgTheme = "true";
    document.head.appendChild(themeScript);
  }

  // Kompakter Stroke-Icon-Satz (24×24, currentColor) – ersetzt Emoji-Icons
  // in Navigation und Oberfläche (Emoji bleiben nur im echten Inhalt).
  const ICONS = {
    balance: '<path d="M12 4v16M5 8h14"/><path d="M5 8l-2.5 5a2.8 2.8 0 0 0 5 0Z"/><path d="M19 8l-2.5 5a2.8 2.8 0 0 0 5 0Z"/>',
    school: '<path d="M12 3 2 8l10 5 10-5Z"/><path d="M5 10v6c0 1.6 3.1 3 7 3s7-1.4 7-3v-6"/>',
    gamepad: '<rect x="2" y="8" width="20" height="10" rx="4"/><path d="M7 12v2M6 13h2M15.5 12.5h.01M17.5 14.5h.01"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 2v4M16 2v4"/>',
    chart: '<path d="M5 20V11M12 20V4M19 20v-6"/>',
    rocket: '<path d="M12 3s5 4 5 9c0 2-1 4-2 5H9c-1-1-2-3-2-5 0-5 5-9 5-9Z"/><path d="M9.5 20l1-3M14.5 20l-1-3"/><circle cx="12" cy="10" r="1.6"/>',
    gear: '<circle cx="12" cy="12" r="3.5"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M19.1 4.9l-1.8 1.8M6.7 17.3l-1.8 1.8"/>',
    doc: '<path d="M6 3h9l3 3v15H6Z"/><path d="M15 3v4h3M9 12h6M9 16h6"/>',
    lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/><path d="M12 15v2"/>',
    book: '<path d="M4 5a2 2 0 0 1 2-2h13v18H6a2 2 0 0 0-2 2Z"/><path d="M8 7h7M8 11h7"/>',
    mail: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="m3 8 9 6 9-6"/>',
    utensils: '<path d="M6 3v6a2.5 2.5 0 0 0 5 0V3M8.5 9v12M17.5 3c-1.7 1.5-2 5-2 7h4c0-2-.3-5.5-2-7ZM17.5 10v11"/>',
    suitcase: '<rect x="4" y="8" width="16" height="12" rx="2"/><path d="M9 8V5h6v3M4 13h16"/>',
    news: '<path d="M4 5h13v15H4Z"/><path d="M17 9h3v9a2 2 0 0 1-2 2M7 9h5M7 13h5M7 16h3"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.2a2.6 2.6 0 1 1 3.6 2.4c-.8.4-1.1.9-1.1 1.7M12 16.5h.01"/>',
    download: '<path d="M12 3v12M7 11l5 5 5-5"/><path d="M4 20h16"/>'
  };

  function icon(name, extraClass = "") {
    const body = ICONS[name];
    if (!body) return "";
    return `<svg class="icon ${extraClass}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${body}</svg>`;
  }

  const navigation = [
    {
      label: "Streitschlichter",
      icon: "balance",
      children: [
        { label: "Startseite", url: "/Streitschlichter/" },
        { label: "Kontakt", url: "/Streitschlichter/Kontakt/" },
        { label: "Aufgaben", url: "/Streitschlichter/Aufgaben/" }
      ]
    },
    {
      label: "Schulleben",
      icon: "school",
      children: [
        { label: "Mensaplan", icon: "utensils", url: "/Schulleben/Mensa/" },
        { label: "Ferienkalender", icon: "calendar", url: "/Schulleben/Ferien/" },
        { label: "Fundsachen", icon: "suitcase", url: "/Schulleben/Fundsachen/" },
        { label: "Spicker", icon: "news", url: "/Spicker/" }
      ]
    },
    {
      label: "Spiele",
      icon: "gamepad",
      url: "/Spiele/"
    }
  ];

  function normalizePath(path) {
    try {
      return decodeURIComponent(path).replace(/\/+$/, "").toLowerCase() || "/";
    } catch {
      return path.replace(/\/+$/, "").toLowerCase() || "/";
    }
  }

  function createNavigation() {
    document.getElementById("fkg-sidebar")?.remove();
    document.getElementById("fkg-menu-overlay")?.remove();
    document.getElementById("fkg-navigation-styles")?.remove();

    const style = document.createElement("style");
    style.id = "fkg-navigation-styles";
    style.textContent = `
      /* EINHEITLICHER HEADER + BURGER: auf jeder Seite exakt gleiche Position */
      header{display:flex !important;align-items:center !important;gap:16px !important;height:72px !important;min-height:72px !important;padding:0 20px !important;box-sizing:border-box !important}
      header .header-inner{display:flex !important;align-items:center !important;gap:16px !important;width:100% !important;max-width:none !important;height:100% !important;min-height:0 !important;margin:0 !important;padding:0 !important}
      .menu-button{order:-1 !important;flex:0 0 42px !important;width:42px !important;height:42px !important;min-width:42px !important;padding:0 !important;margin:0 !important;display:grid !important;place-content:center !important;gap:5px;font-size:22px !important;line-height:1 !important;color:var(--text, #f5f7ff) !important;border-radius:12px !important;cursor:pointer}
      /* LOGO OBEN RECHTS: Bild über "FKG Students" – auf jeder Seite gleich */
      .fkg-header-brand{margin-left:auto;flex:0 0 auto;display:flex;flex-direction:column;align-items:center;gap:3px;text-decoration:none;color:var(--muted,#a4b0c7);line-height:1}
      .fkg-header-brand img{width:34px;height:34px;object-fit:contain;display:block}
      .fkg-header-brand span{font-size:10px;font-weight:700;letter-spacing:.3px;white-space:nowrap}

      /* IMPRESSUM & DATENSCHUTZ IM FOOTER: klar abgetrennt durch feine Linie */
      .footer-legal{width:min(420px,88%);margin:14px auto 18px;padding-top:12px;border-top:1px solid var(--border,rgba(140,160,200,.22));text-align:center;font-size:12px;color:var(--muted,#a4b0c7)}
      .footer-legal a{color:inherit;text-decoration:none;opacity:.85}
      .footer-legal a:hover{opacity:1;text-decoration:underline}
      .footer-legal .sep{opacity:.5;margin:0 8px}

      /* IMPRESSUM & DATENSCHUTZ IN DER SIDEBAR: eigener Block mit Linie */
      .fkg-sidebar-legal{margin-top:18px;padding-top:14px;border-top:1px solid var(--border,rgba(0,0,0,.1))}
      .fkg-sidebar-legal a{display:block;padding:8px 12px;margin:3px 0;color:var(--muted,#6e6e73);text-decoration:none;font-size:13px;border-radius:8px}
      .fkg-sidebar-legal a:hover{background:color-mix(in srgb,var(--text,#1d1d1f) 8%,transparent)}

      #fkg-sidebar{position:fixed;top:0;left:0;width:290px;max-width:85vw;height:100vh;height:100dvh;padding:25px 20px;background:var(--panel,#ffffff);color:var(--text,#1d1d1f);border-right:1px solid var(--border,rgba(0,0,0,.1));z-index:10001;transform:translateX(-105%);transition:transform .3s cubic-bezier(.4,0,.6,1),visibility .3s;overflow-y:auto;visibility:hidden;pointer-events:none;display:flex;flex-direction:column;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;box-sizing:border-box}
      #fkg-sidebar.open{transform:translateX(0);visibility:visible;pointer-events:auto;transition:transform .28s cubic-bezier(.2,.8,.2,1),visibility 0s}
      @media (prefers-reduced-motion: reduce){#fkg-sidebar,#fkg-menu-overlay{transition:none}}
      #fkg-sidebar *{box-sizing:border-box}
      .fkg-sidebar-header{display:flex;justify-content:space-between;align-items:center;padding-bottom:25px;border-bottom:1px solid var(--border,rgba(0,0,0,.1))}
      .fkg-sidebar-logo{color:inherit;font-size:19px;font-weight:800;text-decoration:none}
      .fkg-sidebar-logo span{color:var(--user-accent,#0071e3)}
      .fkg-close-menu{width:38px;height:38px;border:1px solid var(--border,rgba(0,0,0,.1));border-radius:9px;background:var(--card,#f5f5f7);color:var(--text,#1d1d1f);font-size:23px}
      .fkg-sidebar-section{margin-top:30px}
      .fkg-project-toggle{width:100%;display:flex;justify-content:space-between;padding:12px 13px;border:0;border-radius:9px;background:transparent;color:inherit;font:inherit;font-size:14px;text-align:left;cursor:pointer}
      .fkg-project-toggle:hover,.fkg-submenu a:hover,.fkg-sidebar-extra a:hover{background:color-mix(in srgb,var(--text,#1d1d1f) 8%,transparent)}
      .fkg-project-toggle .arrow{transition:transform .25s}
      .fkg-project-toggle.expanded .arrow{transform:rotate(90deg)}
      .fkg-submenu{display:none;padding:5px 0 5px 17px}
      .fkg-submenu.open{display:block}
      .fkg-submenu a,.fkg-sidebar-extra a{display:flex;align-items:center;gap:10px;padding:10px 12px;margin:3px 0;color:var(--muted,#6e6e73);text-decoration:none;font-size:13px;border-radius:8px}
      .fkg-submenu a .icon,.fkg-sidebar-extra a .icon,.fkg-install-guide .icon,.fkg-install-button .icon,.fkg-project-toggle .icon{opacity:.85}
      .fkg-project-toggle{align-items:center;gap:10px}
      .fkg-project-toggle .icon{flex:0 0 auto}
      .fkg-project-toggle span:not(.arrow){flex:1}
      .fkg-submenu a.active{color:var(--user-accent,#0071e3)}
      .fkg-submenu a::before{content:"↳";margin-right:9px;color:var(--user-accent,#0071e3)}
      .fkg-sidebar-install{margin-top:25px;padding-top:18px;border-top:1px solid var(--border,rgba(0,0,0,.1))}
      .fkg-sidebar-install[hidden]{display:none}
      .fkg-install-button{width:100%;padding:12px 13px;border:1px solid var(--user-accent,#0071e3);border-radius:9px;background:transparent;color:var(--user-accent,#0071e3);font:inherit;font-size:14px;font-weight:650;cursor:pointer;text-align:left}
      .fkg-install-button:hover{background:color-mix(in srgb,var(--text,#1d1d1f) 8%,transparent)}
      .fkg-install-hint{margin-top:10px;padding:10px 12px;border-radius:8px;background:var(--card,#f5f5f7);color:var(--muted,#6e6e73);font-size:12px;line-height:1.6}
      .fkg-install-hint[hidden]{display:none}
      .fkg-install-guide{display:flex;align-items:center;gap:10px;margin-top:10px;padding:8px 12px;color:var(--muted,#6e6e73);text-decoration:none;font-size:12px;border-radius:8px}
      .fkg-install-guide:hover{background:color-mix(in srgb,var(--text,#1d1d1f) 8%,transparent)}
      .fkg-sidebar-extra{margin-top:25px;padding-top:18px;border-top:1px solid var(--border,rgba(0,0,0,.1))}
      .fkg-sidebar-extra a{color:var(--user-accent,#0071e3);font-weight:650}
      .fkg-sidebar-contact{margin-top:auto;padding-top:22px;border-top:1px solid var(--border,rgba(0,0,0,.1));color:var(--muted,#6e6e73);font-size:12px;line-height:1.7}
      .fkg-sidebar-contact a{color:var(--user-accent,#0071e3);overflow-wrap:anywhere}
      #fkg-menu-overlay{position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:10000;opacity:0;visibility:hidden;transition:opacity .3s,visibility .3s}
      #fkg-menu-overlay.open{opacity:1;visibility:visible}
      html.fkg-menu-open,body.fkg-menu-open{overflow:hidden;overscroll-behavior:none}
      body.fkg-menu-open{position:fixed;left:0;right:0;width:100%}
    `;
    document.head.appendChild(style);

    // Logo oben rechts: icon-512.png über "FKG Students" – überall einheitlich
    const header = document.querySelector("header");
    if (header) {
      const target = header.querySelector(".header-inner") || header;

      // Burger (drei Striche) sicherstellen: falls die Seite keinen hat,
      // automatisch einen erzeugen – damit auf JEDER Seite das Menü da ist.
      if (!document.getElementById("menuButton")) {
        const burger = document.createElement("button");
        burger.className = "menu-button";
        burger.id = "menuButton";
        burger.type = "button";
        burger.setAttribute("aria-label", "Menü öffnen");
        burger.setAttribute("aria-expanded", "false");
        burger.innerHTML = "<span></span><span></span><span></span>";
        target.prepend(burger);
      } else {
        // ☰-Glyph durch echte drei Striche ersetzen (einheitlicher Look).
        const existing = document.getElementById("menuButton");
        if (existing && existing.textContent.trim() === "☰") {
          existing.innerHTML = "<span></span><span></span><span></span>";
        }
      }

      target.querySelectorAll(".header-tag,.header-info,.header-small,.header-spacer,.small,.fkg-header-brand").forEach(el => el.remove());
      const brand = document.createElement("a");
      brand.className = "fkg-header-brand";
      brand.href = "/";
      brand.setAttribute("aria-label", "FKG Students – Startseite");
      brand.innerHTML = '<img src="/assets/icon-512.png" alt="" width="34" height="34"><span>FKG Students</span>';
      target.appendChild(brand);
    }

    const isStreitschlichter = /^\/Streitschlichter\/.+/i.test(location.pathname);
    let existingBrand = document.querySelector(".site-header .brand, header .brand, header .logo");
    // <div class="brand"> zu <a class="brand" href="/"> machen, damit der
    // "FKG Students"-Text neben dem Burger immer auf die Homepage führt.
    if (existingBrand && existingBrand.tagName !== "A") {
      const link = document.createElement("a");
      link.className = existingBrand.className;
      link.innerHTML = existingBrand.innerHTML;
      existingBrand.replaceWith(link);
      existingBrand = link;
    }
    if (existingBrand) {
      existingBrand.style.fontWeight = "900";
      existingBrand.style.fontSize = "17px";
      existingBrand.style.letterSpacing = ".4px";
      existingBrand.style.textDecoration = "none";
      if (isStreitschlichter) {
        existingBrand.textContent = "Streitschlichter";
        existingBrand.setAttribute("href", "/Streitschlichter/");
      } else {
        existingBrand.innerHTML = "FKG <span>Students</span>";
        existingBrand.setAttribute("href", "/");
      }
    }

    const sidebar = document.createElement("aside");
    sidebar.id = "fkg-sidebar";
    sidebar.setAttribute("aria-label", "Hauptmenü");
    const overlay = document.createElement("div");
    overlay.id = "fkg-menu-overlay";

    const currentPath = normalizePath(location.pathname);
    let html = `
      <div class="fkg-sidebar-header">
        <a href="/" class="fkg-sidebar-logo">FKG <span>Students</span></a>
        <button class="fkg-close-menu" type="button" aria-label="Menü schließen">×</button>
      </div>`;

    navigation.forEach((item, index) => {
      if (!item.children) {
        const isActive = normalizePath(item.url) === currentPath;
        html += `
          <div class="fkg-sidebar-section">
            <a href="${item.url}" class="fkg-project-toggle ${isActive ? "active" : ""}" style="text-decoration:none" ${isActive ? 'aria-current="page"' : ""}>
              ${icon(item.icon)}<span>${item.label}</span>
            </a>
          </div>`;
        return;
      }
      const submenuId = "fkg-submenu-" + index;
      const active = item.children.some(child => normalizePath(child.url) === currentPath);
      html += `
        <div class="fkg-sidebar-section">
          <button class="fkg-project-toggle ${active ? "expanded" : ""}" type="button"
            aria-expanded="${active}" aria-controls="${submenuId}" data-submenu="${submenuId}">
            ${icon(item.icon)}<span>${item.label}</span><span class="arrow">›</span>
          </button>
          <div class="fkg-submenu ${active ? "open" : ""}" id="${submenuId}">`;
      item.children.forEach(child => {
        const isActive = normalizePath(child.url) === currentPath;
        html += `<a href="${child.url}" class="${isActive ? "active" : ""}" ${isActive ? 'aria-current="page"' : ""}>${icon(child.icon)}<span>${child.label}</span></a>`;
      });
      html += "</div></div>";
    });

    html += `
      <div class="fkg-sidebar-install">
        <button class="fkg-install-button" type="button">${icon("download")}<span>App installieren</span></button>
        <div class="fkg-install-hint" hidden>
          Auf dem iPhone/iPad: Tippe in Safari unten auf das Teilen-Symbol
          (Viereck mit Pfeil nach oben) und dann auf „Zum Home-Bildschirm".
        </div>
        <a class="fkg-install-guide" href="/Installation/">${icon("book")}<span>Ausführliche Anleitung</span></a>
      </div>
      <div class="fkg-sidebar-extra">
        <a href="/Stundenplan/">${icon("calendar")}<span>Stundenplan</span></a>
        <a href="/Quiz/">${icon("help")}<span>Klassen-Quiz</span></a>
        <a href="/Umfragen/">${icon("chart")}<span>Pausen-Umfragen</span></a>
        <a href="/Upcoming/">${icon("rocket")}<span>Upcoming</span></a>
        <a href="/Einstellungen/">${icon("gear")}<span>Persönliche Einstellungen</span></a>
      </div>
      <div class="fkg-sidebar-legal">
        <a href="/Impressum/">${icon("doc")}<span>Impressum</span></a>
        <a href="/Datenschutz/">${icon("lock")}<span>Datenschutz</span></a>
      </div>
      <div class="fkg-sidebar-contact">
        Bei Kontaktanfragen wende dich an:<br>
        <a href="mailto:kontakt@owner.fkgstudents.dpdns.org">kontakt@owner.fkgstudents.dpdns.org</a>
      </div>`;

    sidebar.innerHTML = html;
    document.body.append(overlay, sidebar);

    // Einheitlicher Fußbereich für Seiten ohne eigenen (Impressum · Datenschutz).
    if (!document.querySelector(".footer-legal")) {
      const footerLegal = document.createElement("div");
      footerLegal.className = "footer-legal";
      footerLegal.innerHTML =
        '<a href="/Impressum/">Impressum</a><span class="sep">·</span>' +
        '<a href="/Datenschutz/">Datenschutz</a>';
      document.body.append(footerLegal);
    }

    // App-Install-Button verdrahten
    const installBox = sidebar.querySelector(".fkg-sidebar-install");
    const installButton = sidebar.querySelector(".fkg-install-button");
    const installHint = sidebar.querySelector(".fkg-install-hint");

    installButton.addEventListener("click", async () => {
      if (deferredInstallPrompt) {
        const outcome = await window.FKGInstall.prompt();
        if (outcome === "accepted") {
          installBox.hidden = true;
        }
      } else if (fkgIsIos()) {
        // iOS hat keinen Install-Dialog – Anleitung aufklappen.
        installHint.hidden = !installHint.hidden;
      }
    });

    updateInstallBox();

    const menuButton = document.getElementById("menuButton");
    let menuScrollY = 0;
    function openMenu() {
      // Scroll-Lock (auch iOS-sicher): Position merken, Body fixieren.
      menuScrollY = window.scrollY;
      document.body.style.top = menuScrollY ? `-${menuScrollY}px` : "";
      document.body.classList.add("fkg-menu-open");
      document.documentElement.classList.add("fkg-menu-open");
      sidebar.classList.add("open");
      overlay.classList.add("open");
      menuButton?.setAttribute("aria-expanded", "true");
      sidebar.querySelector(".fkg-close-menu")?.focus({ preventScroll: true });
    }
    function closeMenu() {
      sidebar.classList.remove("open");
      overlay.classList.remove("open");
      document.body.classList.remove("fkg-menu-open");
      document.documentElement.classList.remove("fkg-menu-open");
      document.body.style.top = "";
      window.scrollTo(0, menuScrollY);
      menuButton?.setAttribute("aria-expanded", "false");
      menuButton?.focus({ preventScroll: true });
    }

    menuButton?.addEventListener("click", () => {
      sidebar.classList.contains("open") ? closeMenu() : openMenu();
    });
    menuButton?.setAttribute("aria-controls", "fkg-sidebar");
    menuButton?.setAttribute("aria-expanded", "false");
    sidebar.querySelector(".fkg-close-menu").addEventListener("click", closeMenu);
    overlay.addEventListener("click", closeMenu);
    sidebar.querySelectorAll(".fkg-project-toggle").forEach(button => {
      button.addEventListener("click", () => {
        const submenu = document.getElementById(button.dataset.submenu);
        const open = submenu.classList.toggle("open");
        button.classList.toggle("expanded", open);
        button.setAttribute("aria-expanded", String(open));
      });
    });
    sidebar.querySelectorAll("a").forEach(link => link.addEventListener("click", closeMenu));
    document.addEventListener("keydown", event => {
      if (event.key === "Escape" && sidebar.classList.contains("open")) closeMenu();
    });
  }

  // ---- Magnet-Buttons: leichte Ziehkraft zum Cursor (1–3 mm) ----
  // Setzt --mx/--my auf den Buttons, polish.css komponiert das in transform.
  // Nur mit feinem Zeiger + Hover; respektiert Animationen-Toggle & reduced-motion.
  function initButtonMotion() {
    const fine = window.matchMedia && window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!fine || reduced) return;

    const SEL = ".btn-primary,.btn-sec,.button-primary,.button-secondary,.opt-btn," +
      ".kick-btn,.scale-btn,.menu-button,.big-install,.fkg-install-button," +
      ".install-button,.mode-button,.vk-tab,.tab,.file-label,.fkg-close-menu";
    const RADIUS = 90;  // px Einflussradius um den Button
    const PULL = 7;     // px maximale Ziehkraft (≈ 2 mm)
    const raf = window.requestAnimationFrame || (cb => setTimeout(cb, 16));

    let items = [];
    let mouse = null;

    function measure() {
      items = Array.from(document.querySelectorAll(SEL))
        .map(el => {
          const r = el.getBoundingClientRect();
          return (r.width > 0 && r.height > 0)
            ? { el, cx: r.left + r.width / 2, cy: r.top + r.height / 2, hw: r.width / 2, hh: r.height / 2 }
            : null;
        })
        .filter(Boolean);
    }

    function reset() {
      items.forEach(({ el }) => {
        el.style.removeProperty("--mx");
        el.style.removeProperty("--my");
      });
    }

    let frame = 0;
    function apply() {
      frame = 0;
      if (!mouse) return;
      if (document.documentElement.dataset.animations === "off") { reset(); return; }
      const { x: mx, y: my } = mouse;
      for (const it of items) {
        const dx = mx - it.cx;
        const dy = my - it.cy;
        // Abstand zum nähesten Punkt des Buttons (0 = direkt darüber)
        const nx = Math.max(Math.abs(dx) - it.hw, 0);
        const ny = Math.max(Math.abs(dy) - it.hh, 0);
        const d = Math.hypot(nx, ny);
        let tx = 0;
        let ty = 0;
        if (d < RADIUS) {
          const t = 1 - d / RADIUS;
          const len = Math.hypot(dx, dy) || 1;
          tx = (dx / len) * PULL * t;
          ty = (dy / len) * PULL * t;
        }
        it.el.style.setProperty("--mx", tx.toFixed(2) + "px");
        it.el.style.setProperty("--my", ty.toFixed(2) + "px");
      }
    }

    measure();
    window.addEventListener("resize", () => { measure(); }, { passive: true });
    window.addEventListener("scroll", () => { measure(); }, { passive: true });
    document.addEventListener("mousemove", e => {
      mouse = { x: e.clientX, y: e.clientY };
      if (!frame) frame = raf(apply);
    }, { passive: true });
    document.addEventListener("mouseleave", () => {
      mouse = null;
      reset();
    });
  }

  // ---- Sanftes Einblenden beim Scrollen (Progressive Enhancement) ----
  // Die .reveal-Klasse wird NUR per JS vergeben – ohne JavaScript bleibt
  // also alles sichtbar. reduced-motion & Animations-Toggle werden respektiert.
  function initScrollReveal() {
    const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced || document.documentElement.dataset.animations === "off") return;
    if (!("IntersectionObserver" in window)) return;
    let targets;
    try {
      targets = document.querySelectorAll(
        "main .panel, main .card, main .project-card, main .hero-panel," +
        "main .hero-copy, main .hero-aside, main .section-head," +
        "main article, main .day-card, main .benefit"
      );
    } catch { return; }
    if (!targets.length) return;
    try {
      const io = new IntersectionObserver(entries => {
        entries.forEach(entry => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            io.unobserve(entry.target);
          }
        });
      }, { rootMargin: "0px 0px -6% 0px", threshold: 0.06 });
      targets.forEach(el => {
        el.classList.add("reveal");
        io.observe(el);
      });
    } catch {
      // Observer nicht nutzbar – Klassen wieder entfernen, alles bleibt sichtbar.
      targets.forEach(el => el.classList.remove("reveal"));
    }
  }

  function boot() {
    createNavigation();
    initButtonMotion();
    initScrollReveal();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
