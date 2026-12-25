// Stundenplan als Bild exportieren – komplett lokal per Canvas (PNG),
// funktioniert dadurch auch offline. Das Bild ist immer schwarz auf weiß
// (unabhängig vom Theme der Seite): weißer Hintergrund, dunkle Schrift,
// dezente graue Linien – gut lesbar auf dem Handy und im Ausdruck.
// Am Fuß steht der QR-Code des Share-Links (aus qr.js), damit die
// ausgedruckte oder weitergeleitete Version den Plan per Kamera öffnen kann.
(() => {
  "use strict";

  const DAY_SHORT = ["Mo", "Di", "Mi", "Do", "Fr"];
  const FONT_STACK = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";

  // Layout-Maße in logischen Pixeln (exportPng skaliert um Faktor 2,
  // damit das PNG auch auf Retina-Displays scharf ist).
  const MARGIN = 48;
  const TITLE_H = 72;
  const HEAD_H = 56;
  const NR_W = 168;
  const CELL_W = 216;
  const CELL_H = 84;
  const QR_MODULE = 6; // logische Pixel je QR-Modul (>= 12 Gerätepixel im PNG)
  const QR_QUIET = 4; // Ruhezone in Modulen, wie in qr.js
  const FOOTER_GAP = 40;

  const COL = {
    bg: "#ffffff",
    ink: "#1d1d1f",
    muted: "#6e6e73",
    faint: "#c7c7cc",
    headBg: "#f5f5f7",
    line: "#dcdce2",
    qrBorder: "#d9d9e0"
  };

  function fmtMinutes(mins) {
    const h = String(Math.floor(mins / 60)).padStart(2, "0");
    const m = String(mins % 60).padStart(2, "0");
    return h + ":" + m;
  }

  // Text in Zeilen umbrechen (gemessen über ctx.measureText).
  // Lange Wörter werden zeichenweise getrennt; überzählige Zeilen
  // werden mit "…" abgekürzt. Liefert höchstens maxLines Zeilen.
  function wrapText(ctx, text, maxWidth, maxLines) {
    const limit = maxLines || 3;
    const words = String(text || "").trim().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    const fits = (s) => ctx.measureText(s).width <= maxWidth;

    const raw = [];
    let line = "";
    const breakLongWord = (word) => {
      let rest = word;
      while (rest.length && !fits(rest)) {
        let cut = 0;
        while (cut < rest.length && fits(rest.slice(0, cut + 1))) cut++;
        if (cut === 0) cut = 1;
        raw.push(rest.slice(0, cut));
        rest = rest.slice(cut);
      }
      return rest;
    };

    for (const word of words) {
      if (line && fits(line + " " + word)) {
        line += " " + word;
      } else {
        if (line) raw.push(line);
        line = fits(word) ? word : breakLongWord(word);
      }
    }
    if (line) raw.push(line);

    if (raw.length <= limit) return raw;
    const out = raw.slice(0, limit);
    let last = out[limit - 1];
    while (last.length && !fits(last + "…")) last = last.slice(0, -1);
    out[limit - 1] = last ? last + "…" : "…";
    return out;
  }

  // Reines Layout: Bildgröße und QR-Position aus Stundenzahl und
  // QR-Matrixgröße (0 = kein QR-Code, dann kommt der Link als Text).
  function layoutPlanImage(matrixSize, periodCount) {
    const rows = periodCount || 8;
    const tableW = NR_W + CELL_W * 5;
    const width = MARGIN * 2 + tableW;
    const tableY = MARGIN + TITLE_H;
    const tableH = HEAD_H + CELL_H * rows;
    const footerTop = tableY + tableH + FOOTER_GAP;

    let qrRect = null;
    let footerH;
    if (matrixSize) {
      const size = (matrixSize + QR_QUIET * 2) * QR_MODULE;
      qrRect = { x: MARGIN, y: footerTop + 16, size: size, module: QR_MODULE };
      footerH = 16 + size + 52;
    } else {
      footerH = 8 + 2 * 30 + 12;
    }

    return {
      width: width,
      height: footerTop + footerH + MARGIN,
      tableX: MARGIN,
      tableY: tableY,
      tableW: tableW,
      tableH: tableH,
      qrRect: qrRect,
      footerTop: footerTop
    };
  }

  function centerText(ctx, text, cx, y) {
    ctx.textAlign = "center";
    ctx.fillText(text, cx, y);
  }

  // Zeichnet den Plan in ein Canvas-2D-Kontextobjekt.
  // plan: {"1-1": "Mathe", ...} (Tag 1–5, Periode 1–8)
  // matrix: bool[][] aus FkgQr.qrMatrix(url) oder null
  // periods: [{nr, start, end}, ...] in Minuten (aus app.js)
  // url: Share-Link (wird als Text gedruckt, wenn kein QR-Code möglich ist)
  // Gibt das Layout zurück. Verwendet nur fillRect/fillText/measureText.
  function drawPlanImage(ctx, plan, matrix, periods, url) {
    const rows = periods && periods.length ? periods : [];
    const matrixSize = matrix && matrix.length ? matrix.length : 0;
    const layout = layoutPlanImage(matrixSize, rows.length);
    const data = plan || {};
    const tx = layout.tableX, ty = layout.tableY;
    const tableRight = tx + layout.tableW;
    const tableBottom = ty + layout.tableH;

    ctx.textBaseline = "middle";

    // Hintergrund
    ctx.fillStyle = COL.bg;
    ctx.fillRect(0, 0, layout.width, layout.height);

    // Titelzeile
    ctx.fillStyle = COL.ink;
    ctx.font = "700 40px " + FONT_STACK;
    ctx.textAlign = "left";
    ctx.fillText("Mein Stundenplan", tx, ty - TITLE_H / 2 - 4);
    ctx.fillStyle = COL.muted;
    ctx.font = "600 24px " + FONT_STACK;
    ctx.textAlign = "right";
    ctx.fillText("FKG Students", tableRight, ty - TITLE_H / 2 + 2);

    // Kopfzeile
    ctx.fillStyle = COL.headBg;
    ctx.fillRect(tx, ty, layout.tableW, HEAD_H);
    ctx.fillStyle = COL.ink;
    ctx.font = "700 26px " + FONT_STACK;
    centerText(ctx, "Std.", tx + NR_W / 2, ty + HEAD_H / 2);
    for (let d = 0; d < 5; d++) {
      centerText(ctx, DAY_SHORT[d], tx + NR_W + CELL_W * d + CELL_W / 2, ty + HEAD_H / 2);
    }

    // Rasterlinien
    ctx.fillStyle = COL.line;
    for (let c = 0; c <= 5; c++) {
      const x = tx + (c === 0 ? 0 : NR_W + CELL_W * (c - 1));
      ctx.fillRect(x, ty, 2, layout.tableH);
    }
    ctx.fillRect(tableRight - 2, ty, 2, layout.tableH);
    for (let r = 0; r <= rows.length; r++) {
      if (r === 0) ctx.fillRect(tx, ty, layout.tableW, 2);
      else if (r === rows.length) ctx.fillRect(tx, tableBottom - 2, layout.tableW, 2);
      else ctx.fillRect(tx, ty + HEAD_H + CELL_H * (r - 1), layout.tableW, 2);
    }

    // Perioden-Spalte (Nummer + Uhrzeit)
    rows.forEach((p, i) => {
      const cy = ty + HEAD_H + CELL_H * i + CELL_H / 2;
      ctx.fillStyle = COL.ink;
      ctx.font = "700 28px " + FONT_STACK;
      centerText(ctx, p.nr + ".", tx + NR_W / 2, cy - 16);
      ctx.fillStyle = COL.muted;
      ctx.font = "600 20px " + FONT_STACK;
      centerText(ctx, fmtMinutes(p.start) + "–" + fmtMinutes(p.end), tx + NR_W / 2, cy + 20);
    });

    // Fächer
    rows.forEach((p, i) => {
      for (let d = 1; d <= 5; d++) {
        const cx = tx + NR_W + CELL_W * (d - 1) + CELL_W / 2;
        const cy = ty + HEAD_H + CELL_H * i + CELL_H / 2;
        const value = String(data[d + "-" + p.nr] || "").trim();
        if (!value) {
          ctx.fillStyle = COL.faint;
          ctx.font = "600 26px " + FONT_STACK;
          centerText(ctx, "–", cx, cy);
          continue;
        }
        ctx.fillStyle = COL.ink;
        ctx.font = "600 26px " + FONT_STACK;
        const lines = wrapText(ctx, value, CELL_W - 24, 3);
        const lineH = 32;
        lines.forEach((ln, li) => {
          centerText(ctx, ln, cx, cy + (li - (lines.length - 1) / 2) * lineH);
        });
      }
    });

    // Fußzeile: QR-Code (bevorzugt) oder Link als Text
    if (layout.qrRect && matrixSize) {
      const q = layout.qrRect;
      // dezente Umrandung mit Abstand zur Ruhezone
      ctx.fillStyle = COL.qrBorder;
      ctx.fillRect(q.x - 8, q.y - 8, q.size + 16, 3);
      ctx.fillRect(q.x - 8, q.y + q.size + 5, q.size + 16, 3);
      ctx.fillRect(q.x - 8, q.y - 8, 3, q.size + 16);
      ctx.fillRect(q.x + q.size + 5, q.y - 8, 3, q.size + 16);
      // helle Ruhezone + dunkle Module
      ctx.fillStyle = COL.bg;
      ctx.fillRect(q.x, q.y, q.size, q.size);
      ctx.fillStyle = "#000000";
      for (let r = 0; r < matrixSize; r++) {
        const row = matrix[r] || [];
        for (let c = 0; c < matrixSize; c++) {
          if (row[c]) {
            ctx.fillRect(
              q.x + (c + QR_QUIET) * q.module,
              q.y + (r + QR_QUIET) * q.module,
              q.module, q.module
            );
          }
        }
      }
      ctx.fillStyle = COL.muted;
      ctx.font = "600 24px " + FONT_STACK;
      centerText(ctx, "QR-Code scannen, um den Plan zu öffnen.", q.x + q.size / 2, q.y + q.size + 34);
    } else if (url) {
      // Kein QR-Code möglich (Link zu lang): Link als Text unter die Tabelle
      const lines = wrapText(ctx, url, layout.tableW - 4, 2);
      ctx.fillStyle = COL.muted;
      ctx.font = "600 22px " + FONT_STACK;
      ctx.textAlign = "left";
      lines.forEach((ln, i) => {
        ctx.fillText(ln, tx, layout.footerTop + 24 + i * 30);
      });
    }

    return layout;
  }

  // Erstellt das PNG (Blob) mit Faktor 2 für Retina-Displays.
  // Liefert null, wenn der Browser kein Canvas/toBlob kann.
  function exportPng(plan, url, matrix, periods) {
    return new Promise((resolve) => {
      try {
        const rows = periods && periods.length ? periods : [];
        const layout = layoutPlanImage(matrix && matrix.length ? matrix.length : 0, rows.length);
        const canvas = document.createElement("canvas");
        const SCALE = 2;
        canvas.width = layout.width * SCALE;
        canvas.height = layout.height * SCALE;
        const ctx = canvas.getContext("2d");
        if (!ctx || typeof canvas.toBlob !== "function") { resolve(null); return; }
        ctx.scale(SCALE, SCALE);
        drawPlanImage(ctx, plan, matrix, periods, url);
        canvas.toBlob((blob) => resolve(blob), "image/png");
      } catch {
        resolve(null);
      }
    });
  }

  window.FkgPlanExport = { wrapText, layoutPlanImage, drawPlanImage, exportPng, fmtMinutes };
})();
