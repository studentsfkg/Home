// Ideen-Liste mit anonymen Daumen-hoch (Idee 5).
// Reine Anzeige-Logik ohne Supabase-Anbindung – die Seite reicht Daten und
// Abstimm-Funktion herein. anonymous Stimmen, Dedup läuft serverseitig.
(() => {
  "use strict";

  const VOTED_KEY = "fkg_idea_votes_v1";

  function getVoted() {
    try {
      const obj = JSON.parse(localStorage.getItem(VOTED_KEY) || "{}");
      return obj && typeof obj === "object" && !Array.isArray(obj) ? obj : {};
    } catch {
      return {};
    }
  }

  function setVoted(id) {
    const map = getVoted();
    map[id] = true;
    try {
      localStorage.setItem(VOTED_KEY, JSON.stringify(map));
    } catch {
      // Privater Modus – der Server verhindert Doppelstimmen trotzdem.
    }
  }

  function voteLabel(n) {
    return n + (n === 1 ? " Stimme" : " Stimmen");
  }

  // Sortiert nach Stimmen (absteigend), bei Gleichstand nach Datum (neueste zuerst).
  function sortIdeas(items) {
    return [...items].sort((a, b) =>
      (b.votes_count || 0) - (a.votes_count || 0) ||
      new Date(b.created_at || 0) - new Date(a.created_at || 0)
    );
  }

  // Baut die Liste in `container`. `onVote(id, button)` ist async.
  function renderIdeas(container, items, onVote) {
    container.innerHTML = "";
    const list = sortIdeas(Array.isArray(items) ? items : []);
    if (!list.length) {
      const empty = document.createElement("p");
      empty.className = "muted";
      empty.textContent = "Noch keine freigegebenen Ideen – reiche oben den ersten Vorschlag ein!";
      container.appendChild(empty);
      return;
    }
    const voted = getVoted();
    for (const item of list) {
      const card = document.createElement("article");
      card.className = "idea-item";

      const title = document.createElement("h3");
      title.textContent = item.title;

      card.appendChild(title);
      if (item.details) {
        const details = document.createElement("p");
        details.textContent = item.details;
        card.appendChild(details);
      }

      const foot = document.createElement("div");
      foot.className = "idea-foot";
      const count = document.createElement("span");
      count.className = "idea-votes";
      count.textContent = voteLabel(item.votes_count || 0);

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "vote-btn";

      if (voted[item.id]) {
        btn.disabled = true;
        btn.textContent = "Danke – Stimme gezählt";
      } else {
        btn.textContent = "Dafür stimmen";
        btn.setAttribute("aria-label", "Für „" + item.title + "“ stimmen");
        btn.addEventListener("click", () => onVote(item.id, btn, count));
      }

      foot.append(count, btn);
      card.appendChild(foot);
      container.appendChild(card);
    }
  }

  window.FkgIdeas = { VOTED_KEY, getVoted, setVoted, voteLabel, sortIdeas, renderIdeas };
})();
