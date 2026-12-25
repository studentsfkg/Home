// Mensa-Favoriten (Idee 9) – rein lokal auf dem Gerät, kein Server, keine Anmeldung.
// Gerichte mit Stern markieren; die Seite zeigt, wann es sie wieder gibt.
(() => {
  "use strict";

  const FAV_KEY = "fkg_mensa_favorites_v1";
  const DAY_INDEX = { "Montag": 0, "Dienstag": 1, "Mittwoch": 2, "Donnerstag": 3, "Freitag": 4 };
  const DAY_NAMES = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag"];

  function loadFavorites() {
    try {
      const arr = JSON.parse(localStorage.getItem(FAV_KEY) || "[]");
      return Array.isArray(arr) ? arr.filter(x => typeof x === "string") : [];
    } catch {
      return [];
    }
  }

  function saveFavorites(list) {
    try {
      localStorage.setItem(FAV_KEY, JSON.stringify(list));
    } catch {
      // Privater Modus o. Ä. – Favoriten gelten dann nur für diese Sitzung.
    }
  }

  // Tag der Karte (0 = Mo … 4 = Fr); das „Heute“-Badge wird sauber entfernt.
  function cardDayIndex(card) {
    const day = card.querySelector(".day-name");
    if (!day) return -1;
    const clean = day.textContent.replace("Heute", "").trim();
    const idx = DAY_INDEX[clean];
    return typeof idx === "number" ? idx : -1;
  }

  // Tage bis zum nächsten Termin (0 = heute). Wochenenden zählen mit.
  function daysUntil(dayIdx, now) {
    const today = (now.getDay() + 6) % 7; // 0 = Mo … 6 = So
    let diff = dayIdx - today;
    if (diff < 0) diff += 7;
    return diff;
  }

  function nextText(dayIdx, now) {
    const diff = daysUntil(dayIdx, now);
    if (diff === 0) return "heute";
    if (diff === 1) return "morgen";
    return "in " + diff + " Tagen";
  }

  function starSvg() {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", "M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z");
    svg.appendChild(path);
    return svg;
  }

  const favListEl = document.getElementById("favList");
  const favHintEl = document.getElementById("favHint");
  let favorites = loadFavorites();

  function renderFavorites() {
    if (!favListEl || !favHintEl) return;
    favListEl.innerHTML = "";
    const now = new Date();
    const cards = [...document.querySelectorAll(".day-card")];

    // Nur Favoriten anzeigen, die es im Plan noch gibt – in Wochen-Reihenfolge.
    const entries = [];
    for (const card of cards) {
      const nameEl = card.querySelector(".food-name");
      if (!nameEl) continue;
      const dish = nameEl.textContent.trim();
      const dayIdx = cardDayIndex(card);
      if (favorites.includes(dish) && dayIdx >= 0) {
        entries.push({ dish, dayIdx });
      }
    }
    entries.sort((a, b) => a.dayIdx - b.dayIdx);

    favHintEl.hidden = entries.length > 0;
    for (const entry of entries) {
      const li = document.createElement("li");
      const name = document.createElement("strong");
      name.textContent = entry.dish;
      const daySpan = document.createElement("span");
      daySpan.textContent = " – " + DAY_NAMES[entry.dayIdx];
      const when = document.createElement("span");
      when.className = "fav-when";
      when.textContent = nextText(entry.dayIdx, now);
      if (when.textContent === "heute") when.classList.add("today");
      li.append(name, daySpan, when);
      favListEl.appendChild(li);
    }
  }

  function updateButtons() {
    document.querySelectorAll(".fav-btn").forEach(btn => {
      const dish = btn.dataset.dish;
      const active = favorites.includes(dish);
      btn.setAttribute("aria-pressed", String(active));
      btn.setAttribute("aria-label", active
        ? dish + " aus Favoriten entfernen"
        : dish + " als Favorit merken");
    });
  }

  // Stern-Schalter an jede Tageskarte setzen.
  document.querySelectorAll(".day-card").forEach(card => {
    const nameEl = card.querySelector(".food-name");
    if (!nameEl) return;
    const dish = nameEl.textContent.trim();
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "fav-btn";
    btn.dataset.dish = dish;
    btn.appendChild(starSvg());
    btn.addEventListener("click", () => {
      if (favorites.includes(dish)) {
        favorites = favorites.filter(x => x !== dish);
      } else {
        favorites = favorites.concat(dish);
      }
      saveFavorites(favorites);
      updateButtons();
      renderFavorites();
    });
    card.appendChild(btn);
  });

  updateButtons();
  renderFavorites();

  // Für Tests von außen nutzbar.
  window.FkgMensaFav = {
    FAV_KEY,
    loadFavorites,
    daysUntil,
    nextText
  };
})();
