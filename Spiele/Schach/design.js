// Brett- und Figuren-Design: Vorlagen, eigene Farben und Speichern im Browser.
// Alles läuft lokal (localStorage) – es wird nichts an einen Server geschickt.

const STORAGE_KEY = "fkg-schach-design";

export const BOARD_THEMES = [
  { id: "klassisch",  name: "Klassisch",  light: "#f0d9b5", dark: "#b58863", mark: "#f2e06b" },
  { id: "gruen",      name: "Grün",       light: "#ffffdd", dark: "#86a666", mark: "#f6eb72" },
  { id: "blau",       name: "Blau",       light: "#dee3e6", dark: "#8ca2ad", mark: "#9fd3e8" },
  { id: "dunkel",     name: "Dunkel",     light: "#7c8798", dark: "#3a4454", mark: "#c9d66b" },
  { id: "mitternacht", name: "Mitternacht", light: "#46577d", dark: "#222c44", mark: "#8fb2ff" },
  { id: "kontrast",   name: "Kontrast",   light: "#ffffff", dark: "#1b1b1b", mark: "#ffd400" }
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
  return {
    theme: themeIds.includes(saved.theme) ? saved.theme : DEFAULT_DESIGN.theme,
    light: cleanColor(saved.light, DEFAULT_DESIGN.light),
    dark: cleanColor(saved.dark, DEFAULT_DESIGN.dark),
    mark: cleanColor(saved.mark, DEFAULT_DESIGN.mark),
    pieceSet: typeof saved.pieceSet === "string" ? saved.pieceSet : DEFAULT_DESIGN.pieceSet,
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
