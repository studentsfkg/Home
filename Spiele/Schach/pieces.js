// Figuren-Darstellungen für das Schachbrett.
// Alle Sets sind selbst gemacht bzw. nutzen Unicode-Zeichen – keine fremden
// Grafiken, also keine Lizenzfragen.
// Farben kommen aus CSS-Variablen: --pf (Füllung) und --ps (Kontur).
// So kann man Brett und Figuren frei umfärben.

// Gefüllte Unicode-Figuren für BEIDE Seiten – die Farbe macht den Unterschied.
// (Die "weißen" Unicode-Zeichen wären nur Umrisse und ließen sich schlechter färben.)
const GLYPH = { k: "♚", q: "♛", r: "♜", b: "♝", n: "♞", p: "♟" };

// Deutsche Kurznamen (König, Dame, Turm, Läufer, Springer, Bauer).
const LETTER = { k: "K", q: "D", r: "T", b: "L", n: "S", p: "B" };

export const PIECE_NAMES = {
  k: "König", q: "Dame", r: "Turm", b: "Läufer", n: "Springer", p: "Bauer"
};

// Selbst gezeichnete Silhouetten (viewBox 0 0 45 45).
const BASE = '<rect x="10.5" y="34.8" width="24" height="4.4" rx="1.7"/>';

const CLASSIC = {
  p: '<circle cx="22.5" cy="12.6" r="5.3"/>' +
     '<path d="M17.2 18.4h10.6c0 2.2-1.4 3.5-2.6 4.4 1.9 2.6 3.6 6.2 4.3 12.2h-14c.7-6 2.4-9.6 4.3-12.2-1.2-.9-2.6-2.2-2.6-4.4z"/>' +
     BASE,
  r: '<path d="M12.5 10.5h4.6v3.2h3.2v-3.2h4.4v3.2h3.2v-3.2h4.6v8.4l-3.1 2.6v9.6l3.1 3.4h-20l3.1-3.4v-9.6l-3.1-2.6z"/>' +
     BASE,
  n: '<path d="M13.4 20.6c1.6-2.6 4.1-4.6 6.6-6.1l.9-4.3 2.7 2.7c3.6 1.1 6.5 3.7 8 7.2 1.4 3.4 1.9 7.2 1.9 11v3.6h-19.6v-2.6c0-3.1 1.1-5.3 2.7-7.3-1.5.6-3.1.5-4.1-.6-1-1.1-.9-2.6.9-3.6z"/>' +
     '<circle cx="17.6" cy="19.4" r="1.25" class="piece-eye"/>' +
     BASE,
  b: '<circle cx="22.5" cy="9.4" r="2.7"/>' +
     '<path d="M22.5 12.4c4.7 3.1 7.7 7.5 7.7 11.7 0 3.4-2.4 6-5.2 7.5h-5c-2.8-1.5-5.2-4.1-5.2-7.5 0-4.2 3-8.6 7.7-11.7z"/>' +
     '<path d="M16.8 31.4h11.4c1.6 0 2.7 1.2 2.7 2.5h-16.8c0-1.3 1.1-2.5 2.7-2.5z"/>' +
     '<path class="piece-line" d="M22.5 17.4v7.4M18.9 21.1h7.2"/>' +
     BASE,
  q: '<circle cx="22.5" cy="7.6" r="2.4"/>' +
     '<circle cx="11.8" cy="12.2" r="2.1"/>' +
     '<circle cx="33.2" cy="12.2" r="2.1"/>' +
     '<circle cx="16.9" cy="9.2" r="2.1"/>' +
     '<circle cx="28.1" cy="9.2" r="2.1"/>' +
     '<path d="M11.5 14.2l3.5 13.8h15l3.5-13.8-5 5.6-2.5-8-3 9-3-9-2.5 8z"/>' +
     '<path d="M14.6 27.8h15.8c0 2.6-1 4.2-1.5 6.6h-12.8c-.5-2.4-1.5-4-1.5-6.6z"/>' +
     BASE,
  k: '<path class="piece-line" d="M22.5 5.6v7.6M18.8 9.2h7.4"/>' +
     '<path d="M22.5 14.2c-3-3.1-7.6-3.6-9.6-1-2 2.6-1 6.1 1.5 8.6 2 2 3.6 4.1 4.1 6.6h8c.5-2.5 2.1-4.6 4.1-6.6 2.5-2.5 3.5-6 1.5-8.6-2-2.6-6.6-2.1-9.6 1z"/>' +
     '<path d="M16.4 28.2h12.2c0 2.4-.9 4-1.4 6.2h-9.4c-.5-2.2-1.4-3.8-1.4-6.2z"/>' +
     BASE
};

// Schlichte, geometrische Formen – zweite selbst gezeichnete Variante.
const MODERN = {
  p: '<circle cx="22.5" cy="15" r="6"/>' +
     '<path d="M16 34.8c0-6 2.5-9 6.5-9s6.5 3 6.5 9z"/>' +
     BASE,
  r: '<path d="M13.5 11h18v7h-3v13h-12v-13h-3z"/>' +
     '<path class="piece-line" d="M18.5 11v5M26.5 11v5"/>' +
     BASE,
  n: '<path d="M14 34.8v-7.8c0-4 2-6.2 5-8.2h-6l2-5 5-2 1-5.4 4 5.6c4.2 2.2 6.5 6.8 6.5 13v9.8z"/>' +
     '<circle cx="19.4" cy="17.6" r="1.2" class="piece-eye"/>' +
     BASE,
  b: '<path d="M22.5 9l7 14c0 4-3 6-7 6s-7-2-7-6z"/>' +
     '<circle cx="22.5" cy="8" r="2.6"/>' +
     BASE,
  q: '<path d="M11 13l4 15h15l4-15-6 6-5.5-8-5.5 8z"/>' +
     '<circle cx="22.5" cy="8.5" r="2.6"/>' +
     BASE,
  k: '<path d="M14 15h17l-2.5 14h-12z"/>' +
     '<path class="piece-line" d="M22.5 6v8M18.5 10h8"/>' +
     BASE
};

export const PIECE_SETS = [
  {
    id: "symbole",
    name: "Symbole",
    hint: "Klassische Schachzeichen – gut lesbar.",
    render(type) {
      return `<text class="piece-glyph" x="22.5" y="35.5" text-anchor="middle" font-size="36">${GLYPH[type]}</text>`;
    }
  },
  {
    id: "klassisch",
    name: "Klassisch",
    hint: "Selbst gezeichnete Figuren mit Kontur.",
    render(type) { return CLASSIC[type]; }
  },
  {
    id: "modern",
    name: "Modern",
    hint: "Schlichte geometrische Formen.",
    render(type) { return MODERN[type]; }
  },
  {
    id: "buchstaben",
    name: "Buchstaben",
    hint: "K, D, T, L, S, B – deutsche Kurznamen.",
    render(type) {
      return `<text class="piece-letter" x="22.5" y="31" text-anchor="middle" font-size="24">${LETTER[type]}</text>`;
    }
  }
];

export function getPieceSet(id) {
  return PIECE_SETS.find(set => set.id === id) ?? PIECE_SETS[0];
}

/**
 * Erzeugt das SVG für eine Figur.
 * @param {string} type  p, n, b, r, q, k
 * @param {string} color w oder b
 * @param {string} setId Name des Figuren-Sets
 */
export function pieceSvg(type, color, setId) {
  const set = getPieceSet(setId);
  const side = color === "w" ? "white" : "black";
  return `<svg class="piece piece-${side} set-${set.id}" viewBox="0 0 45 45" ` +
    `aria-hidden="true" focusable="false">${set.render(type, color)}</svg>`;
}
