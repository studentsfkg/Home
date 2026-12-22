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
      box.hidden = false;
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
    themeColor.content = "#0b1020";
    document.head.appendChild(themeColor);
  }

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/sw.js").catch(error => {
        console.error("FKG Students: Service Worker konnte nicht registriert werden.", error);
      });
    });
  }

  if (!document.querySelector('script[data-fkg-theme]')) {
    const themeScript = document.createElement("script");
    themeScript.src = "/assets/theme.js";
    themeScript.dataset.fkgTheme = "true";
    document.head.appendChild(themeScript);
  }

  const navigation = [
    {
      label: "⚖ Streitschlichter",
      children: [
        { label: "Startseite", url: "/Streitschlichter/" },
        { label: "Kontakt", url: "/Streitschlichter/Kontakt/" },
        { label: "Aufgaben", url: "/Streitschlichter/Aufgaben/" }
      ]
    },
    {
      label: "🏫 Schulleben",
      children: [
        { label: "Mensaplan", url: "/Schulleben/Mensa/" },
        { label: "Ferienkalender", url: "/Schulleben/Ferien/" },
        { label: "Fundsachen", url: "/Schulleben/Fundsachen/" },
        { label: "Spicker", url: "/Spicker/" }
      ]
    },
    {
      label: "🎮 Spiele",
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
      .fkg-sidebar-legal{margin-top:18px;padding-top:14px;border-top:1px solid rgba(255,255,255,.09)}
      .fkg-sidebar-legal a{display:block;padding:8px 12px;margin:3px 0;color:#a0a9bd;text-decoration:none;font-size:13px;border-radius:8px}
      .fkg-sidebar-legal a:hover{background:rgba(255,255,255,.08)}

      #fkg-sidebar{position:fixed;top:0;left:0;width:290px;max-width:85vw;height:100vh;height:100dvh;padding:25px 20px;background:var(--user-background,#151a27);color:var(--text,#f4f6fc);border-right:1px solid rgba(255,255,255,.09);z-index:10001;transform:translateX(-105%);transition:transform .3s ease;overflow-y:auto;visibility:hidden;display:flex;flex-direction:column;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;box-sizing:border-box}
      #fkg-sidebar.open{transform:translateX(0);visibility:visible}
      #fkg-sidebar *{box-sizing:border-box}
      .fkg-sidebar-header{display:flex;justify-content:space-between;align-items:center;padding-bottom:25px;border-bottom:1px solid rgba(255,255,255,.09)}
      .fkg-sidebar-logo{color:inherit;font-size:19px;font-weight:800;text-decoration:none}
      .fkg-sidebar-logo span{color:var(--user-accent,#6598ff)}
      .fkg-close-menu{width:38px;height:38px;border:1px solid rgba(255,255,255,.09);border-radius:9px;background:#191e2b;color:white;font-size:23px}
      .fkg-sidebar-section{margin-top:30px}
      .fkg-project-toggle{width:100%;display:flex;justify-content:space-between;padding:12px 13px;border:0;border-radius:9px;background:transparent;color:inherit;font:inherit;font-size:14px;text-align:left;cursor:pointer}
      .fkg-project-toggle:hover,.fkg-submenu a:hover,.fkg-sidebar-extra a:hover{background:rgba(255,255,255,.08)}
      .fkg-project-toggle .arrow{transition:transform .25s}
      .fkg-project-toggle.expanded .arrow{transform:rotate(90deg)}
      .fkg-submenu{display:none;padding:5px 0 5px 17px}
      .fkg-submenu.open{display:block}
      .fkg-submenu a,.fkg-sidebar-extra a{display:block;padding:10px 12px;margin:3px 0;color:#a0a9bd;text-decoration:none;font-size:13px;border-radius:8px}
      .fkg-submenu a.active{color:var(--user-accent,#8eb3ff)}
      .fkg-submenu a::before{content:"↳";margin-right:9px;color:var(--user-accent,#6598ff)}
      .fkg-sidebar-install{margin-top:25px;padding-top:18px;border-top:1px solid rgba(255,255,255,.09)}
      .fkg-sidebar-install[hidden]{display:none}
      .fkg-install-button{width:100%;padding:12px 13px;border:1px solid var(--user-accent,#6598ff);border-radius:9px;background:transparent;color:var(--user-accent,#8eb3ff);font:inherit;font-size:14px;font-weight:650;cursor:pointer;text-align:left}
      .fkg-install-button:hover{background:rgba(255,255,255,.08)}
      .fkg-install-hint{margin-top:10px;padding:10px 12px;border-radius:8px;background:rgba(255,255,255,.06);color:#a0a9bd;font-size:12px;line-height:1.6}
      .fkg-install-hint[hidden]{display:none}
      .fkg-install-guide{display:block;margin-top:10px;padding:8px 12px;color:#a0a9bd;text-decoration:none;font-size:12px;border-radius:8px}
      .fkg-install-guide:hover{background:rgba(255,255,255,.08)}
      .fkg-sidebar-extra{margin-top:25px;padding-top:18px;border-top:1px solid rgba(255,255,255,.09)}
      .fkg-sidebar-extra a{color:var(--user-accent,#8eb3ff);font-weight:650}
      .fkg-sidebar-contact{margin-top:auto;padding-top:22px;border-top:1px solid rgba(255,255,255,.09);color:#a0a9bd;font-size:12px;line-height:1.7}
      .fkg-sidebar-contact a{color:var(--user-accent,#8eb3ff);overflow-wrap:anywhere}
      #fkg-menu-overlay{position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:10000;opacity:0;visibility:hidden;transition:opacity .3s,visibility .3s}
      #fkg-menu-overlay.open{opacity:1;visibility:visible}
      body.fkg-menu-open{overflow:hidden}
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
        burger.textContent = "☰";
        target.prepend(burger);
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
        <a href="/" class="fkg-sidebar-logo">FKG<span>.</span>STUDENTS</a>
        <button class="fkg-close-menu" type="button" aria-label="Menü schließen">×</button>
      </div>`;

    navigation.forEach((item, index) => {
      if (!item.children) {
        const isActive = normalizePath(item.url) === currentPath;
        html += `
          <div class="fkg-sidebar-section">
            <a href="${item.url}" class="fkg-project-toggle ${isActive ? "active" : ""}" style="text-decoration:none" ${isActive ? 'aria-current="page"' : ""}>
              <span>${item.label}</span>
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
            <span>${item.label}</span><span class="arrow">›</span>
          </button>
          <div class="fkg-submenu ${active ? "open" : ""}" id="${submenuId}">`;
      item.children.forEach(child => {
        const isActive = normalizePath(child.url) === currentPath;
        html += `<a href="${child.url}" class="${isActive ? "active" : ""}" ${isActive ? 'aria-current="page"' : ""}>${child.label}</a>`;
      });
      html += "</div></div>";
    });

    html += `
      <div class="fkg-sidebar-install">
        <button class="fkg-install-button" type="button">📱 App installieren</button>
        <div class="fkg-install-hint" hidden>
          Auf dem iPhone/iPad: Tippe in Safari unten auf das Teilen-Symbol
          (Viereck mit Pfeil nach oben) und dann auf „Zum Home-Bildschirm".
        </div>
        <a class="fkg-install-guide" href="/Installation/">📖 Ausführliche Anleitung</a>
      </div>
      <div class="fkg-sidebar-extra">
        <a href="/Stundenplan/">📅 Stundenplan</a>
        <a href="/Quiz/">🏆 Klassen-Quiz</a>
        <a href="/Umfragen/">🗳️ Pausen-Umfragen</a>
        <a href="/Upcoming/">🚀 Upcoming</a>
        <a href="/Einstellungen/">⚙ Persönliche Einstellungen</a>
      </div>
      <div class="fkg-sidebar-legal">
        <a href="/Impressum/">📄 Impressum</a>
        <a href="/Datenschutz/">🔒 Datenschutz</a>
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
    function openMenu() {
      sidebar.classList.add("open");
      overlay.classList.add("open");
      document.body.classList.add("fkg-menu-open");
      menuButton?.setAttribute("aria-expanded", "true");
    }
    function closeMenu() {
      sidebar.classList.remove("open");
      overlay.classList.remove("open");
      document.body.classList.remove("fkg-menu-open");
      menuButton?.setAttribute("aria-expanded", "false");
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
      if (event.key === "Escape") closeMenu();
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", createNavigation);
  } else {
    createNavigation();
  }
})();
