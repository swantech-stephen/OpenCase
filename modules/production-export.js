// Shared module: ProductionExport
// Builds a document production: one PDF per exhibit, each page Bates-stamped, plus an index of what was produced.
// The app keeps page images (JPEG) and page text, not the uploaded files, so each exhibit's PDF is rebuilt from
// them: a page with an image becomes that image, a text-only page (Word or text files) is set as text.
// Pure logic with no DOM: the browser decodes images and zips the result (export-evidence-zip.js); tests use require().
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ProductionExport = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const isNode = typeof module === "object" && module.exports;
  const docs = () => (isNode ? require("./case-documents") : self.CaseDocs);
  const bates = () => (isNode ? require("./bates-numbering") : self.BatesNumbering);

  const LETTER = [612, 792];
  const MARGIN = 36;
  const STAMP_SIZE = 9;
  const TEXT_SIZE = 10;
  const LEADING = 13;
  const WRAP = 92;          // characters per line of a text page at 10pt Helvetica (roughly)

  const str = v => (v == null ? "" : String(v));
  // The file an exhibit came from: kept on the exhibit by older cases, on each page by newer ones ("lease.pdf (Pg 2)")
  const sourceOf = ex => str(ex.sourceFile || (Array.isArray(ex.pages) && ex.pages[0] && ex.pages[0].sourceFile)).replace(/\s*\(Pg \d+\)\s*$/i, "");

  // --- Choosing what to produce ------------------------------------------------------------------

  /**
   * The evidence to produce, in exhibit order:
   * [{ ex, index, label, pages, batesStart, batesEnd, pageBates, fileName, originals }], where fileName is the name of
   * its rebuilt PDF and originals the uploaded files stored for its pages ({ id, name, type, size, sha256 }).
   * `ids` limits it to those exhibit ids; omitted, every exhibit. Bates numbers are the case's own, so the export
   * matches the binder and the document list.
   */
  function plan(caseData, ids) {
    const B = bates();
    const numbers = B.calculateExhibitBates(caseData).exhibits;
    const wanted = Array.isArray(ids) ? new Set(ids) : null;
    return docs().exhibits(caseData).map((ex, index) => {
      const label = ex.id || `Exhibit ${index + 1}`;
      const n = numbers[index] || {};
      const pages = Array.isArray(ex.pages) && ex.pages.length ? ex.pages : [{ rawText: ex.rawText || "" }];
      const pageBates = pages.map((_, p) => (n.pageBates && n.pageBates[p]) || (p === 0 ? n.batesStart || "" : ""));
      const originals = [];
      pages.forEach(page => {
        const o = page && page.original;
        if (o && o.id && !originals.some(x => x.id === o.id)) originals.push(o);
      });
      return { ex, index, label, pages, batesStart: n.batesStart || "", batesEnd: n.batesEnd || "", pageBates, fileName: fileNameFor(label, n, ex), originals };
    }).filter(entry => !wanted || wanted.has(entry.ex.id));
  }

  /** A name that sorts in Bates order and is safe on every system: "PLTF-000001-000003 Exhibit 1 - lease.pdf". */
  function fileNameFor(label, numbers, ex) {
    const source = sourceOf(ex).replace(/\.[a-z0-9]{1,5}$/i, "");
    const range = numbers.batesStart
      ? (numbers.batesEnd && numbers.batesEnd !== numbers.batesStart ? `${numbers.batesStart}-${numbers.batesEnd.replace(/^\D*/, "")}` : numbers.batesStart)
      : "";
    const name = [range, label, source && source !== label ? `- ${source}` : ""].filter(Boolean).join(" ");
    return `${name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "_").replace(/\s+/g, " ").trim().slice(0, 150)}.pdf`;
  }

  /**
   * The name of an original in the production: the exhibit's Bates name with the original's own extension, and
   * "(2 of 3)" when the exhibit was made from several files. "PLTF-000001-000003 Exhibit 1 - lease.docx".
   */
  function originalNameFor(entry, original, i = 0) {
    const ext = (/\.([a-z0-9]{1,8})$/i.exec(str(original && original.name)) || [])[1];
    const part = entry.originals.length > 1 ? ` (${i + 1} of ${entry.originals.length})` : "";
    const base = entry.fileName.replace(/\.pdf$/i, "");
    const own = str(original && original.name).replace(/\.[a-z0-9]{1,8}$/i, "");
    // Name it after the original when the exhibit's name came from a different file
    const named = entry.originals.length > 1 && own && !base.endsWith(own) ? `${base}${part} - ${own}` : `${base}${part}`;
    return `${named.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "_").slice(0, 180)}${ext ? `.${ext.toLowerCase()}` : ""}`;
  }

  /**
   * The production index as CSV: one row per exhibit. An entry's `produced` ([{ file, as: "original" | "PDF" }]) is
   * what went into the zip for it; without it, its rebuilt PDF.
   */
  function indexCsv(entries) {
    const cell = v => {
      const s = str(v).replace(/\s+/g, " ").trim();
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const rows = [["Bates start", "Bates end", "Exhibit", "Pages", "Produced as", "Files in this production", "Original file", "SHA-256 of the original", "Description", "Tags"]];
    entries.forEach(e => {
      const produced = Array.isArray(e.produced) ? e.produced : [{ file: e.fileName, as: "PDF" }];
      const kinds = [...new Set(produced.map(p => p.as))];
      rows.push([
      e.batesStart, e.batesEnd, e.label, e.pages.length,
      kinds.includes("original") ? (kinds.length > 1 ? "original and Bates-stamped PDF" : "original") : "Bates-stamped PDF (rebuilt from pages)",
      produced.map(p => p.file).join("; "),
      (e.originals || []).map(o => o.name).join("; ") || sourceOf(e.ex),
      (e.originals || []).map(o => o.sha256 || "").filter(Boolean).join("; "),
      e.ex.userDescription || e.ex.description || "",
      docs().customTags(e.ex).join("; ")
      ]);
    });
    return rows.map(r => r.map(cell).join(",")).join("\r\n") + "\r\n";
  }

  // --- A minimal PDF writer ----------------------------------------------------------------------

  /** Text PDF's standard fonts can show: Latin-1 with typographic quotes and dashes made plain. */
  function latin1(text) {
    return str(text)
      .replace(/[‘’‚‛]/g, "'").replace(/[“”„‟]/g, '"').replace(/[–—]/g, "-").replace(/…/g, "...")
      .replace(/[^\x09\x0a\x0d\x20-\x7e\xa0-\xff]/g, "?");
  }
  const pdfString = text => `(${latin1(text).replace(/[\\()]/g, m => `\\${m}`).replace(/[\r\n\t]/g, " ")})`;

  /** Wraps text to lines of at most `width` characters, keeping its own line breaks. */
  function wrap(text, width = WRAP) {
    const lines = [];
    latin1(text).replace(/\r\n?/g, "\n").split("\n").forEach(para => {
      let line = "";
      para.split(/(\s+)/).forEach(word => {
        if (!word) return;
        while (word.length > width) {           // a word longer than a line is cut
          if (line.trim()) { lines.push(line.trimEnd()); line = ""; }
          lines.push(word.slice(0, width));
          word = word.slice(width);
        }
        if ((line + word).length > width) { lines.push(line.trimEnd()); line = /^\s+$/.test(word) ? "" : word; }
        else line += word;
      });
      lines.push(line.trimEnd());
    });
    while (lines.length && !lines[lines.length - 1]) lines.pop();
    return lines;
  }

  /** The stamp drawn on a page: a white box with the Bates number, bottom right. */
  function stampOps(text, width) {
    if (!text) return "";
    const w = latin1(text).length * STAMP_SIZE * 0.6 + 8;
    const x = width - MARGIN / 2 - w;
    const y = 10;
    return `q 1 g ${x.toFixed(2)} ${y} ${w.toFixed(2)} ${STAMP_SIZE + 6} re f Q\n`
      + `BT /F1 ${STAMP_SIZE} Tf 0 g ${(x + 4).toFixed(2)} ${y + 4} Td ${pdfString(text)} Tj ET\n`;
  }

  /**
   * One PDF from pages. Each page is { jpeg: Uint8Array, width, height } (image pixels) or { text }, with an
   * optional `stamp` (its Bates number). An image is fitted to a Letter page turned to match it; text that runs
   * past one page continues on the next, stamped "<number> (cont.)". Returns a Uint8Array.
   */
  function buildPdf(pages) {
    const objects = [];             // index i is object i+1; each is an array of string / Uint8Array parts
    const add = parts => { objects.push(parts); return objects.length; };
    add([]);                        // 1: catalog, filled in last
    add([]);                        // 2: page tree, filled in last
    const font = add(["<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"]);
    const kids = [];

    const addPage = (size, content, resources) => {
      const stream = add([`<< /Length ${content.length} >>\nstream\n`, content, "\nendstream"]);
      kids.push(add([`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${size[0]} ${size[1]}] /Resources << /Font << /F1 ${font} 0 R >>${resources} >> /Contents ${stream} 0 R >>`]));
    };

    (pages || []).forEach(page => {
      if (page && page.jpeg && page.width > 0 && page.height > 0) {
        const size = page.width > page.height ? [LETTER[1], LETTER[0]] : LETTER;
        const image = add([`<< /Type /XObject /Subtype /Image /Width ${page.width} /Height ${page.height} /ColorSpace /${page.components === 1 ? "DeviceGray" : "DeviceRGB"} /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.jpeg.length} >>\nstream\n`, page.jpeg, "\nendstream"]);
        const boxW = size[0] - MARGIN;
        const boxH = size[1] - MARGIN - 14;     // room for the stamp below
        const scale = Math.min(boxW / page.width, boxH / page.height);
        const w = page.width * scale;
        const h = page.height * scale;
        const x = (size[0] - w) / 2;
        const y = 14 + (size[1] - 14 - h) / 2;
        addPage(size, `q ${w.toFixed(2)} 0 0 ${h.toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)} cm /Im0 Do Q\n${stampOps(page.stamp, size[0])}`, ` /XObject << /Im0 ${image} 0 R >>`);
        return;
      }
      const lines = wrap(page && page.text);
      const perPage = Math.floor((LETTER[1] - 2 * MARGIN - 14) / LEADING);
      const chunks = [];
      for (let i = 0; i < lines.length; i += perPage) chunks.push(lines.slice(i, i + perPage));
      if (!chunks.length) chunks.push(["(This page has no text or image.)"]);
      chunks.forEach((chunk, i) => {
        const body = chunk.map((line, n) => `${n ? "T* " : ""}${pdfString(line)} Tj`).join("\n");
        const stamp = page && page.stamp ? `${page.stamp}${i ? " (cont.)" : ""}` : "";
        addPage(LETTER, `BT /F1 ${TEXT_SIZE} Tf ${LEADING} TL ${MARGIN} ${LETTER[1] - MARGIN - TEXT_SIZE} Td\n${body}\nET\n${stampOps(stamp, LETTER[0])}`, "");
      });
    });

    objects[0] = ["<< /Type /Catalog /Pages 2 0 R >>"];
    objects[1] = [`<< /Type /Pages /Kids [${kids.map(k => `${k} 0 R`).join(" ")}] /Count ${kids.length} >>`];

    const chunks = [];
    let length = 0;
    const put = part => {
      const bytes = typeof part === "string" ? latin1Bytes(part) : part;
      chunks.push(bytes);
      length += bytes.length;
    };
    put("%PDF-1.4\n%\xe2\xe3\xcf\xd3\n");
    const offsets = objects.map((parts, i) => {
      const at = length;
      put(`${i + 1} 0 obj\n`);
      parts.forEach(put);
      put("\nendobj\n");
      return at;
    });
    const xref = length;
    put(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map(o => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`);
    put(`trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

    const out = new Uint8Array(length);
    let at = 0;
    chunks.forEach(c => { out.set(c, at); at += c.length; });
    return out;
  }

  function latin1Bytes(text) {
    const bytes = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i) & 0xff;
    return bytes;
  }

  /** The pixel size of a baseline or progressive JPEG, from its SOF marker, or null. */
  function jpegSize(bytes) {
    if (!bytes || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
    let i = 2;
    while (i + 9 < bytes.length) {
      if (bytes[i] !== 0xff) { i++; continue; }
      const marker = bytes[i + 1];
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; }
      const len = (bytes[i + 2] << 8) | bytes[i + 3];
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return { height: (bytes[i + 5] << 8) | bytes[i + 6], width: (bytes[i + 7] << 8) | bytes[i + 8], components: bytes[i + 9] };
      }
      i += 2 + len;
    }
    return null;
  }

  return { sourceOf, plan, originalNameFor, fileNameFor, indexCsv, buildPdf, wrap, jpegSize, latin1 };
});
