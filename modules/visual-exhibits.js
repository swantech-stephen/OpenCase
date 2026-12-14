// Shared module: VisualExhibits (issue #276)
// Turns chosen chronology facts and side-by-side page comparisons into demonstrative slides: a title slide, one
// slide per fact (its date, what happened, the first page it cites and a timeline bar), and comparison slides.
// imagesPdf() builds a landscape PDF from JPEG slide images, so the slides can be filed or handed up as a PDF.
// No DOM code: visual-exhibits-view.js draws the slides on a canvas and records the video.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.VisualExhibits = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const ref = () => (isNode ? require("./exhibit-ref") : self.ExhibitRef);
  const docs = () => (isNode ? require("./case-documents") : self.CaseDocs);

  const TAG = /#\[([^\]]+)\]/g;
  const stripTags = text => String(text ?? "").replace(TAG, "").replace(/\s{2,}/g, " ").trim();
  const tagsOf = text => [...String(text ?? "").matchAll(TAG)].map(m => m[1].trim());

  function caseTitle(caseData) {
    const info = caseData?.caseInfo || {};
    const p = String(info.plaintiff || "").trim(), d = String(info.defendant || "").trim();
    return p || d ? `${p || "Plaintiff"} v. ${d || "Defendant"}` : "Demonstrative exhibit";
  }

  /** What a tag shows on a slide: { label, image (data URL or ""), text }. Null when the tag points nowhere. */
  function pageFor(caseData, tag) {
    const hit = ref().resolve(caseData, tag);
    if (!hit) return null;
    const store = docs();
    let doc = null;
    if (hit.kind === "exhibit") doc = store.exhibits(caseData)[hit.index];
    else if (hit.kind === "answer") doc = store.answer(caseData);
    else if (hit.kind === "complaint") doc = store.complaint ? store.complaint(caseData) : null;
    else if (hit.kind === "discovery") doc = store.discovery(caseData)[hit.index];
    const pages = (doc && doc.pages) || [];
    const pg = pages[hit.page != null ? hit.page : 0] || {};
    const image = typeof pg.imageBase64 === "string" && pg.imageBase64.startsWith("data:image/") ? pg.imageBase64 : "";
    return { label: tag, image, text: String(pg.rawText || "").slice(0, 600) };
  }

  const dateValue = d => { const t = Date.parse(d); return Number.isFinite(t) ? t : null; };

  /**
   * Slides for the chosen facts (indices into caseData.timeline, shown in date order) and comparisons
   * ([[tagA, tagB], …]). Each fact slide carries the dates of every chosen fact so the bar can mark where it falls.
   */
  function slides(caseData, { facts = [], comparisons = [], title = "" } = {}) {
    const timeline = caseData?.timeline || [];
    const chosen = [...new Set(facts)].filter(i => timeline[i]).map(i => ({ i, item: timeline[i] }))
      .sort((a, b) => (dateValue(a.item.date) ?? Infinity) - (dateValue(b.item.date) ?? Infinity));
    const dates = chosen.map(c => String(c.item.date || ""));
    const out = [{ type: "title", title: title || caseTitle(caseData), subtitle: `Demonstrative exhibit · ${chosen.length} event${chosen.length === 1 ? "" : "s"}` }];
    chosen.forEach((c, step) => {
      const tags = tagsOf(c.item.event);
      const page = tags.map(t => pageFor(caseData, t)).find(Boolean) || null;
      out.push({ type: "fact", index: c.i, date: String(c.item.date || ""), text: stripTags(c.item.event), source: tags.join("; "), page, step, dates });
    });
    for (const pair of comparisons) {
      const [a, b] = (pair || []).map(t => String(t || "").trim());
      const left = a && pageFor(caseData, a), right = b && pageFor(caseData, b);
      if (left && right) out.push({ type: "compare", left, right });
    }
    return out;
  }

  /** Breaks text into lines of at most `max` characters, at spaces where it can. */
  function wrap(text, max = 60) {
    const lines = [];
    let line = "";
    for (const word of String(text ?? "").split(/\s+/).filter(Boolean)) {
      if (!line) line = word;
      else if ((line + " " + word).length <= max) line += " " + word;
      else { lines.push(line); line = word; }
      while (line.length > max) { lines.push(line.slice(0, max)); line = line.slice(max); }
    }
    if (line) lines.push(line);
    return lines;
  }

  /** A PDF with one landscape page per JPEG ({ bytes: Uint8Array, width, height }), each filling its page. */
  function imagesPdf(jpegs) {
    const enc = s => Uint8Array.from(String(s), c => c.charCodeAt(0) & 255);
    const parts = [], offsets = [];
    let size = 0;
    const push = bytes => { parts.push(bytes); size += bytes.length; };
    const obj = (n, body, stream) => {
      offsets[n] = size;
      push(enc(`${n} 0 obj\n${body}\n`));
      if (stream) { push(enc("stream\n")); push(stream); push(enc("\nendstream\n")); }
      push(enc("endobj\n"));
    };
    push(enc("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n"));
    const W = 792, H = 612; // US Letter, landscape
    const kids = jpegs.map((_, k) => `${3 + k * 3} 0 R`).join(" ");
    obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
    obj(2, `<< /Type /Pages /Kids [${kids}] /Count ${jpegs.length} >>`);
    jpegs.forEach((img, k) => {
      const page = 3 + k * 3, image = page + 1, content = page + 2;
      const scale = Math.min(W / img.width, H / img.height);
      const w = img.width * scale, h = img.height * scale, x = (W - w) / 2, y = (H - h) / 2;
      const draw = enc(`q ${w.toFixed(2)} 0 0 ${h.toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)} cm /Im0 Do Q`);
      obj(page, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im0 ${image} 0 R >> >> /Contents ${content} 0 R >>`);
      obj(image, `<< /Type /XObject /Subtype /Image /Width ${img.width} /Height ${img.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${img.bytes.length} >>`, img.bytes);
      obj(content, `<< /Length ${draw.length} >>`, draw);
    });
    const count = 3 + jpegs.length * 3;
    const xref = size;
    let table = `xref\n0 ${count}\n0000000000 65535 f \n`;
    for (let n = 1; n < count; n++) table += `${String(offsets[n]).padStart(10, "0")} 00000 n \n`;
    push(enc(`${table}trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`));
    const out = new Uint8Array(size);
    let at = 0;
    for (const p of parts) { out.set(p, at); at += p.length; }
    return out;
  }

  const fileName = (caseData, ext) => `${caseTitle(caseData).replace(/[^\w.-]+/g, " ").trim().replace(/\s+/g, "-")}-demonstrative.${ext}`;

  return { stripTags, tagsOf, caseTitle, pageFor, slides, wrap, imagesPdf, fileName };
});
