// Brett- und Figuren-Design: Vorlagen, eigene Farben und Speichern im Browser.
// Alles läuft lokal (localStorage) – es wird nichts an einen Server geschickt.

const STORAGE_KEY = "fkg-schach-design";

// Gruppen, in denen die Vorlagen im Design-Panel angezeigt werden.
export const THEME_GROUPS = [
  { id: "natur", name: "Holz & Natur" },
  { id: "bunt", name: "Bunt" },
  { id: "dunkel", name: "Dunkel & Kontrast" }
];

// Jede Vorlage braucht genug Abstand zwischen hell und dunkel, damit die
// Figuren auf beiden Feldern lesbar bleiben. "mark" hebt den letzten Zug hervor.
export const BOARD_THEMES = [
  // --- Holz & Natur ---
  { id: "klassisch",  group: "natur", name: "Klassisch",   light: "#f0d9b5", dark: "#b58863", mark: "#f2e06b" },
  { id: "gruen",      group: "natur", name: "Grün",        light: "#ffffdd", dark: "#86a666", mark: "#f6eb72" },
  { id: "wald",       group: "natur", name: "Wald",        light: "#c3d1ae", dark: "#41603c", mark: "#f4e07a" },
  { id: "sand",       group: "natur", name: "Sand",        light: "#f8eed6", dark: "#c09a63", mark: "#8fc4e8" },
  { id: "blau",       group: "natur", name: "Blau",        light: "#dee3e6", dark: "#8ca2ad", mark: "#9fd3e8" },
  { id: "schiefer",   group: "natur", name: "Schiefer",    light: "#cfd8e3", dark: "#55677d", mark: "#ffd54f" },

  // --- Bunt ---
  { id: "smaragd",    group: "bunt",  name: "Smaragd",     light: "#e9f6ec", dark: "#2f7d5c", mark: "#ffd54f" },
  { id: "minze",      group: "bunt",  name: "Minze",       light: "#e8fbf1", dark: "#4fae86", mark: "#ffcf5c" },
  { id: "tuerkis",    group: "bunt",  name: "Türkis",      light: "#ddf6f3", dark: "#12a09a", mark: "#ffe066" },
  { id: "ozean",      group: "bunt",  name: "Ozean",       light: "#d8eef7", dark: "#2b7a99", mark: "#ffd166" },
  { id: "eis",        group: "bunt",  name: "Eis",         light: "#f1f7ff", dark: "#7ba7db", mark: "#ffd54f" },
  { id: "lavendel",   group: "bunt",  name: "Lavendel",    light: "#ece5f8", dark: "#7d5ba6", mark: "#ffd54f" },
  { id: "aubergine",  group: "bunt",  name: "Aubergine",   light: "#e8dcef", dark: "#56356b", mark: "#f5c86b" },
  { id: "rose",       group: "bunt",  name: "Rosé",        light: "#fde8f1", dark: "#c2578a", mark: "#ffe066" },
  { id: "koralle",    group: "bunt",  name: "Koralle",     light: "#ffe9e1", dark: "#d1674f", mark: "#ffd166" },
  { id: "feuer",      group: "bunt",  name: "Feuer",       light: "#ffe6d5", dark: "#bf3b2b", mark: "#ffe066" },
  { id: "weinrot",    group: "bunt",  name: "Weinrot",     light: "#f7e4e7", dark: "#8c3a4b", mark: "#ffd166" },
  { id: "bernstein",  group: "bunt",  name: "Bernstein",   light: "#fff2d6", dark: "#d18b2c", mark: "#7fb3ff" },

  // --- Dunkel & Kontrast ---
  { id: "dunkel",     group: "dunkel", name: "Dunkel",      light: "#7c8798", dark: "#3a4454", mark: "#c9d66b" },
  { id: "mitternacht", group: "dunkel", name: "Mitternacht", light: "#46577d", dark: "#222c44", mark: "#8fb2ff" },
  { id: "neon",       group: "dunkel", name: "Neon",        light: "#455779", dark: "#161f2e", mark: "#39ff88" },
  { id: "kohle",      group: "dunkel", name: "Kohle",       light: "#6b6b73", dark: "#2b2b31", mark: "#ff9f43" },
  { id: "kontrast",   group: "dunkel", name: "Kontrast",    light: "#ffffff", dark: "#1b1b1b", mark: "#ffd400" }
];

export const DEFAULT_DESIGN = {
  theme: "klassisch",
  light: "#f0d9b5",
  dark: "#b58863",
  mark: "#f2e06b",
  // "klassisch" ist gezeichnetes SVG und sieht auf jedem Gerät gleich aus –
  // anders als "symbole", das eine Schriftart mit Schachzeichen braucht.
  pieceSet: "klassisch",
  whiteFill: "#f7f9fc",
  whiteStroke: "#2a3242",
  blackFill: "#2a3242",
  blackStroke: "#f7f9fc",
  coords: true
};

const HEX = /^#[0-9a-fA-F]{6}$/;

function cleanColor(value, fallback) {
  return typeof value === "string" && HEX.test(value) ? value : fallback;
}

// Liest das gespeicherte Design und prüft jeden Wert (kein kaputtes CSS).
export function loadDesign() {
  let saved = null;
  try {
    saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
  } catch {
    saved = null;
  }
  if (!saved || typeof saved !== "object") return { ...DEFAULT_DESIGN };

  const themeIds = BOARD_THEMES.map(theme => theme.id).concat("custom");
  const pieceSetIds = ["symbole", "klassisch", "modern", "buchstaben"];
  return {
    theme: themeIds.includes(saved.theme) ? saved.theme : DEFAULT_DESIGN.theme,
    light: cleanColor(saved.light, DEFAULT_DESIGN.light),
    dark: cleanColor(saved.dark, DEFAULT_DESIGN.dark),
    mark: cleanColor(saved.mark, DEFAULT_DESIGN.mark),
    pieceSet: pieceSetIds.includes(saved.pieceSet) ? saved.pieceSet : DEFAULT_DESIGN.pieceSet,
    whiteFill: cleanColor(saved.whiteFill, DEFAULT_DESIGN.whiteFill),
    whiteStroke: cleanColor(saved.whiteStroke, DEFAULT_DESIGN.whiteStroke),
    blackFill: cleanColor(saved.blackFill, DEFAULT_DESIGN.blackFill),
    blackStroke: cleanColor(saved.blackStroke, DEFAULT_DESIGN.blackStroke),
    coords: saved.coords !== false
  };
}

export function saveDesign(design) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(design));
  } catch {
    // Privat-Modus o. ä. – Design gilt dann nur für diese Sitzung.
  }
}

export function applyTheme(design, themeId) {
  const theme = BOARD_THEMES.find(item => item.id === themeId);
  if (!theme) return { ...design, theme: "custom" };
  return { ...design, theme: theme.id, light: theme.light, dark: theme.dark, mark: theme.mark };
}

// Schreibt die Farben als CSS-Variablen an die Wurzel, damit auch Figuren
// außerhalb des Bretts (Umwandlungs-Dialog, geschlagene Figuren) sie erben.
export function applyDesign(design, boardElement) {
  const style = document.documentElement.style;
  style.setProperty("--sq-light", design.light);
  style.setProperty("--sq-dark", design.dark);
  style.setProperty("--sq-mark", design.mark);
  style.setProperty("--white-fill", design.whiteFill);
  style.setProperty("--white-stroke", design.whiteStroke);
  style.setProperty("--black-fill", design.blackFill);
  style.setProperty("--black-stroke", design.blackStroke);
  boardElement.dataset.pieceSet = design.pieceSet;
  boardElement.classList.toggle("no-coords", !design.coords);
}
