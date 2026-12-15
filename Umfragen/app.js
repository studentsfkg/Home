import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = "https://rsshyrnohmiotwohspvw.supabase.co";
const SUPABASE_KEY = "sb_publishable_olgYybAcmvNySIl_-xyknw_41MZ_XXR";
const sb = createClient(SUPABASE_URL, SUPABASE_KEY);

const VOTED_KEY = "fkg_pausen_polls_voted_v1";
const ALLOWED_CREATORS = ["paul.schumacher.2011@gmail.com", "smv@fkgstudents.dpdns.org"];

const pollsContainer = document.getElementById("pollsContainer");
const newPollForm = document.getElementById("newPollForm");
const pollQuestion = document.getElementById("pollQuestion");
const pollOptA = document.getElementById("pollOptA");
const pollOptB = document.getElementById("pollOptB");
const pollMsg = document.getElementById("pollMsg");

const adminSection = document.getElementById("admin");
const adminLoginBox = document.getElementById("adminLoginBox");
const adminLoginForm = document.getElementById("adminLoginForm");
const adminEmail = document.getElementById("adminEmail");
const adminPass = document.getElementById("adminPass");
const adminMsg = document.getElementById("adminMsg");
const adminContent = document.getElementById("adminContent");
const adminUserLabel = document.getElementById("adminUserLabel");
const adminLogoutBtn = document.getElementById("adminLogoutBtn");

function getVoted() {
  try { return JSON.parse(localStorage.getItem(VOTED_KEY) || "{}"); }
  catch { return {}; }
}

function setVoted(pollId, choice) {
  const map = getVoted();
  map[pollId] = choice;
  localStorage.setItem(VOTED_KEY, JSON.stringify(map));
}

function renderPolls(polls) {
  if (!polls || polls.length === 0) {
    pollsContainer.innerHTML = '<p class="muted">Noch keine Umfragen vorhanden.</p>';
    return;
  }
  const voted = getVoted();
  pollsContainer.innerHTML = "";

  for (const p of polls) {
    const card = document.createElement("article");
    card.className = "poll-card";

    const q = document.createElement("h2");
    q.className = "poll-q";
    q.textContent = p.question;

    const total = (p.votes_a || 0) + (p.votes_b || 0);
    const pctA = total ? Math.round(((p.votes_a || 0) / total) * 100) : 0;
    const pctB = total ? 100 - pctA : 0;
    const myChoice = voted[p.id];
    const hasVoted = myChoice === "a" || myChoice === "b";

    const opts = document.createElement("div");
    opts.className = "poll-options";

    const makeBtn = (choice, label, pct) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `opt-btn opt-${choice}` + (myChoice === choice ? " chosen" : "");
      btn.disabled = hasVoted;

      const bar = document.createElement("div");
      bar.className = "opt-bar";
      bar.style.transform = `scaleX(${hasVoted ? pct / 100 : 0})`;

      const inner = document.createElement("div");
      inner.className = "opt-inner";
      const lbl = document.createElement("span");
      lbl.className = "opt-label";
      lbl.textContent = label;
      const pctEl = document.createElement("span");
      pctEl.className = "opt-pct";
      pctEl.textContent = hasVoted ? `${pct}%` : "";
      inner.append(lbl, pctEl);

      btn.append(bar, inner);
      btn.addEventListener("click", async () => {
        if (getVoted()[p.id]) return;
        btn.disabled = true;
        const { error } = await sb.rpc("vote_pausen_poll", { poll_id: p.id, choice });
        if (!error) {
          setVoted(p.id, choice);
          loadPolls();
          return;
        }
        if (/abgestimmt/i.test(error.message || "")) {
          // Server weiß es besser als der Browser: Stimme wurde schon gezählt.
          setVoted(p.id, choice);
          loadPolls();
          return;
        }
        btn.disabled = false;
        pollMsg.textContent = "Deine Stimme konnte nicht gezählt werden. Bitte versuche es erneut.";
        pollMsg.style.color = "#f87171";
      });
      return btn;
    };

    opts.append(makeBtn("a", p.option_a, pctA), makeBtn("b", p.option_b, pctB));

    const meta = document.createElement("p");
    meta.className = "poll-meta";
    meta.textContent = `${total} ${total === 1 ? "Stimme" : "Stimmen"}`;

    card.append(q, opts, meta);
    pollsContainer.appendChild(card);
  }
}

async function loadPolls() {
  const { data, error } = await sb
    .from("pausen_polls")
    .select("*")
    .order("created_at", { ascending: false });
  if (error) {
    pollsContainer.innerHTML = "";
    const err = document.createElement("p");
    err.className = "muted";
    err.textContent = "Fehler beim Laden: " + (error.message || "Unbekannter Fehler");
    pollsContainer.append(err);
    return;
  }
  renderPolls(data);
}

newPollForm.addEventListener("submit", async e => {
  e.preventDefault();
  pollMsg.textContent = "Wird veröffentlicht …";
  const { error } = await sb.from("pausen_polls").insert({
    question: pollQuestion.value.trim(),
    option_a: pollOptA.value.trim(),
    option_b: pollOptB.value.trim()
  });
  if (error) {
    pollMsg.textContent = "Fehler: " + error.message;
    pollMsg.style.color = "#f87171";
  } else {
    pollQuestion.value = "";
    pollOptA.value = "";
    pollOptB.value = "";
    pollMsg.textContent = "Umfrage veröffentlicht!";
    pollMsg.style.color = "#34d399";
    loadPolls();
  }
});

function updateAdminVisibility() {
  if (adminSection) adminSection.hidden = window.location.hash !== "#admin";
}

async function checkAdmin() {
  const { data } = await sb.auth.getUser();
  const email = (data?.user?.email || "").toLowerCase();
  if (email && ALLOWED_CREATORS.includes(email)) {
    adminLoginBox.hidden = true;
    adminContent.hidden = false;
    adminUserLabel.textContent = "Angemeldet als " + email;
  } else {
    adminLoginBox.hidden = false;
    adminContent.hidden = true;
  }
}

adminLoginForm.addEventListener("submit", async e => {
  e.preventDefault();
  adminMsg.textContent = "Anmeldung läuft …";
  const { data, error } = await sb.auth.signInWithPassword({
    email: adminEmail.value.trim(),
    password: adminPass.value
  });
  if (error) {
    adminMsg.textContent = "Fehler: " + error.message;
    return;
  }
  const email = (data?.user?.email || "").toLowerCase();
  if (!ALLOWED_CREATORS.includes(email)) {
    await sb.auth.signOut();
    adminMsg.textContent = "Kein Zugriff – nur für Admin oder SMV.";
    return;
  }
  adminMsg.textContent = "";
  checkAdmin();
});

adminLogoutBtn.addEventListener("click", async () => {
  await sb.auth.signOut();
  checkAdmin();
});

window.addEventListener("hashchange", updateAdminVisibility);
updateAdminVisibility();
checkAdmin();
loadPolls();
