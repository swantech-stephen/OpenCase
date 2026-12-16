// Exhibit stickers and stamped trial copies (issue #566): a printable sheet of exhibit stickers (P-1, P-2 … with the
// case number) laid out for common label sheets, and the text stamped on each trial exhibit's pages: the exhibit
// sticker on the first page and, if asked, Bates-style page numbers (P-1-0002) on the rest. Pure logic shared by
// the browser and the tests; the browser draws the stamps with the production export's PDF tools.
//
//   ExhibitStickers.SHEETS                                 ->  label sheet layouts, in inches
//   ExhibitStickers.stickers(caseData, { each, skip })     ->  [{ heading, number, caseNo } or null for a skipped label]
//   ExhibitStickers.sheetHtml(caseData, { sheet, each, skip })  ->  printable pages of stickers
//   ExhibitStickers.stampFor(caseData, label, index, { pageNumbers })  ->  the text for page index of an exhibit
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ExhibitStickers = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const trial = () => (isNode ? require("./trial-exhibits") : self.TrialExhibits);
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));

  // Letter-size sheets. left/top: the first label's corner; pitch: label size plus the gap to the next one.
  const SHEETS = {
    "5160": { name: "Avery 5160 / 8160: 30 per sheet, 2⅝ × 1 in", cols: 3, rows: 10, w: 2.625, h: 1, left: 0.1875, top: 0.5, pitchX: 2.75, pitchY: 1 },
    "5163": { name: "Avery 5163 / 8163: 10 per sheet, 4 × 2 in", cols: 2, rows: 5, w: 4, h: 2, left: 0.15625, top: 0.5, pitchX: 4.1875, pitchY: 2 },
    "5167": { name: "Avery 5167 / 8167: 80 per sheet, 1¾ × ½ in", cols: 4, rows: 20, w: 1.75, h: 0.5, left: 0.28125, top: 0.5, pitchX: 2.0625, pitchY: 0.5 }
  };
  const MAX_EACH = 10;

  /** "PLAINTIFF'S EXHIBIT" or "DEFENDANT'S EXHIBIT", from the trial numbering's prefix */
  function heading(caseData) {
    return trial().prefix(caseData) === "D-" ? "DEFENDANT'S EXHIBIT" : "PLAINTIFF'S EXHIBIT";
  }

  const caseNoOf = caseData => str(caseData && caseData.caseInfo && caseData.caseInfo.caseNumber);

  /** One sticker per trial exhibit (each: how many of each), after `skip` labels already used on the sheet */
  function stickers(caseData, { each = 1, skip = 0 } = {}) {
    const n = Math.max(1, Math.min(MAX_EACH, Math.floor(Number(each)) || 1));
    const out = Array.from({ length: Math.max(0, Math.floor(Number(skip)) || 0) }, () => null);
    const head = heading(caseData), caseNo = caseNoOf(caseData);
    trial().list(caseData).forEach(t => { for (let i = 0; i < n; i++) out.push({ heading: head, number: t.label, caseNo }); });
    return out;
  }

  /** Printable pages of stickers, positioned in inches for the chosen label sheet */
  function sheetHtml(caseData, { sheet = "5160", each = 1, skip = 0 } = {}) {
    const s = SHEETS[sheet] || SHEETS["5160"];
    const all = stickers(caseData, { each, skip });
    const per = s.cols * s.rows;
    const size = Math.min(s.h * 0.42, s.w / 6) * 72;        // the number's font size in points
    const pages = [];
    for (let at = 0; at < all.length; at += per) {
      const cells = all.slice(at, at + per).map((k, i) => {
        if (!k) return "";
        const x = s.left + (i % s.cols) * s.pitchX, y = s.top + Math.floor(i / s.cols) * s.pitchY;
        return `<div class="es-sticker" style="left:${x}in;top:${y}in;width:${s.w}in;height:${s.h}in">`
          + `<div class="es-heading" style="font-size:${(size * 0.32).toFixed(1)}pt">${esc(k.heading)}</div>`
          + `<div class="es-number" style="font-size:${size.toFixed(1)}pt">${esc(k.number)}</div>`
          + (k.caseNo ? `<div class="es-case" style="font-size:${(size * 0.3).toFixed(1)}pt">Case No. ${esc(k.caseNo)}</div>` : "")
          + `</div>`;
      }).join("");
      pages.push(`<div class="es-page">${cells}</div>`);
    }
    return pages.join("");
  }

  /** The stamp on page `index` (0-based) of a trial exhibit: the sticker on the first, page numbers if asked */
  function stampFor(caseData, label, index, { pageNumbers = false } = {}) {
    if (index === 0) {
      const caseNo = caseNoOf(caseData);
      return `${heading(caseData)} ${label}${caseNo ? `   Case No. ${caseNo}` : ""}${pageNumbers ? `   ${label}-0001` : ""}`;
    }
    return pageNumbers ? `${label}-${String(index + 1).padStart(4, "0")}` : "";
  }

  /** A file name for a stamped copy: "P-3 - lease (stamped).pdf" */
  function fileName(label, original) {
    const base = str(original).replace(/\.[a-z0-9]{1,5}$/i, "") || "exhibit";
    return trial().fileName(label, `${base} (stamped).pdf`);
  }

  return { SHEETS, MAX_EACH, heading, stickers, sheetHtml, stampFor, fileName };
});
