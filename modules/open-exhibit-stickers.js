// Exhibit stickers and stamped trial copies (issue #566): print a sheet of stickers for the trial exhibits, and
// download each trial exhibit with its sticker stamped on the first page (and page numbers if asked), named by
// trial number. Original PDFs are stamped as they are; other exhibits become a PDF of their pages. Logic is in
// exhibit-stickers.js; the PDF tools are the production export's.

const esEsc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/** Prints the sticker sheet. opts: { sheet: "5160" | "5163" | "5167", each, skip } */
window.printExhibitStickers = function printExhibitStickers(opts = {}) {
  const html = ExhibitStickers.sheetHtml(caseData, opts);
  if (!html) { notify("Pick the trial exhibits first (Motions & trial → Trial exhibits).", "info"); return false; }
  let host = document.getElementById("stickerPrint");
  if (!host) { host = document.createElement("div"); host.id = "stickerPrint"; document.body.appendChild(host); }
  host.innerHTML = html;
  document.body.classList.add("printing-stickers");
  const done = () => { document.body.classList.remove("printing-stickers"); window.removeEventListener("afterprint", done); };
  window.addEventListener("afterprint", done);
  window.print();
  setTimeout(done, 1000);
  return true;
};

/** The stamped files, keyed by file name: { files: { name: Uint8Array }, stats } */
window.stampedTrialExhibitFiles = async function stampedTrialExhibitFiles({ pageNumbers = false } = {}) {
  const plan = new Map(ProductionExport.plan(caseData).map(e => [ProductionExport.keyOf(e.ex), e]));
  const files = {};
  const stats = { stamped: [], rebuilt: [], textPages: 0 };
  for (const t of TrialExhibits.list(caseData)) {
    const entry = plan.get(t.key);
    if (!entry) continue;
    const stamp = (i) => ExhibitStickers.stampFor(caseData, t.label, i, { pageNumbers });
    const pdfOriginal = entry.originals.find(o => /\.pdf$/i.test(o.name || ""));
    if (pdfOriginal) {
      const bytes = await productionOriginal(pdfOriginal);
      const stamped = bytes && await stampOriginalPdf(bytes, i => stamp(i));
      if (stamped) { files[ExhibitStickers.fileName(t.label, pdfOriginal.name)] = stamped; stats.stamped.push(t.label); continue; }
    }
    const pages = [];
    for (let p = 0; p < entry.pages.length; p++) {
      const page = entry.pages[p] || {};
      const image = await productionImage(page.imageBase64);
      if (!image) stats.textPages++;
      pages.push({ ...(image || { text: page.rawText || page.textExtract || page.extractedText || "" }), stamp: stamp(p) });
    }
    files[ExhibitStickers.fileName(t.label, ProductionExport.sourceOf(entry.ex) || entry.ex.id)] = ProductionExport.buildPdf(pages);
    stats.rebuilt.push(t.label);
  }
  return { files, stats };
};

/** Downloads the stamped trial exhibits as a zip named by case number and date */
window.downloadStampedTrialExhibits = async function downloadStampedTrialExhibits(opts = {}) {
  if (typeof fflate === "undefined") { notify("The zip library didn't load. Check your connection and reload the page.", "error"); return null; }
  if (!TrialExhibits.list(caseData).length) { notify("Pick the trial exhibits first (Motions & trial → Trial exhibits).", "info"); return null; }
  notify("Stamping the trial exhibits…", "info");
  const { files, stats } = await stampedTrialExhibitFiles(opts);
  const zip = fflate.zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, [v, { level: 0 }]])));
  const caseNumber = String(caseData.caseInfo?.caseNumber || "").replace(/[^\w.-]+/g, "_");
  const name = `trial-exhibits-stamped-${caseNumber ? `${caseNumber}-` : ""}${new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10)}.zip`;
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(new Blob([zip], { type: "application/zip" })), download: name });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  const n = Object.keys(files).length;
  notify(`Downloaded ${n} stamped trial exhibit${n === 1 ? "" : "s"}.${stats.rebuilt.length ? ` ${stats.rebuilt.join(", ")} had no stored original PDF, so a PDF of the pages was stamped instead.` : ""}`, "success");
  return { name, count: n, stats };
};

window.openExhibitStickers = async function openExhibitStickers() {
  const list = TrialExhibits.list(caseData);
  const content = document.createElement("div");
  content.className = "exhibit-stickers";
  if (!list.length) {
    content.innerHTML = `<p>No trial exhibits yet. Pick them in Motions &amp; trial → Trial exhibits, then come back.</p>`;
    await openDialog({ title: "Exhibit stickers", content, actions: [{ label: "Close", value: "close", variant: "primary" }] });
    return;
  }
  content.innerHTML = `
    <p class="es-intro">Courts expect each exhibit marked with its trial number before trial. Print stickers for ${list.length} trial exhibit${list.length === 1 ? "" : "s"} (${esEsc(list.map(t => t.label).join(", "))}), or download each exhibit with its sticker stamped on the first page.${caseData.caseInfo?.caseNumber ? "" : " Add the case number in the case details so it prints too."}</p>
    <fieldset class="es-group"><legend>Stickers</legend>
      <label>Label sheet <select class="field-input" data-es-sheet>${Object.entries(ExhibitStickers.SHEETS).map(([id, s]) => `<option value="${id}">${esEsc(s.name)}</option>`).join("")}</select></label>
      <label>Stickers per exhibit <input type="number" class="field-input" data-es-each min="1" max="${ExhibitStickers.MAX_EACH}" value="1"></label>
      <label>Labels already used on the sheet <input type="number" class="field-input" data-es-skip min="0" value="0"></label>
      <p class="muted">Print at 100% (actual size), not "fit to page". Try a plain sheet first and hold it over the labels.</p>
      <button type="button" class="btn btn-primary" data-es-print>Print stickers</button>
    </fieldset>
    <fieldset class="es-group"><legend>Stamped copies</legend>
      <label class="es-check"><input type="checkbox" data-es-pages> Number every page (${esEsc(list[0].label)}-0001, ${esEsc(list[0].label)}-0002 …)</label>
      <button type="button" class="btn" data-es-download>Download stamped copies</button>
    </fieldset>
    <div class="es-preview" aria-label="Sticker preview">${ExhibitStickers.stickers(caseData).slice(0, 3).map(k => `<div class="es-chip"><span>${esEsc(k.heading)}</span><strong>${esEsc(k.number)}</strong>${k.caseNo ? `<span>Case No. ${esEsc(k.caseNo)}</span>` : ""}</div>`).join("")}</div>`;
  const opts = () => ({ sheet: content.querySelector("[data-es-sheet]").value, each: Number(content.querySelector("[data-es-each]").value), skip: Number(content.querySelector("[data-es-skip]").value) });
  content.addEventListener("click", e => {
    if (e.target.closest("[data-es-print]")) printExhibitStickers(opts());
    if (e.target.closest("[data-es-download]")) downloadStampedTrialExhibits({ pageNumbers: content.querySelector("[data-es-pages]").checked });
  });
  content.addEventListener("keydown", e => { if (e.key === "Enter" && e.target.matches("input")) e.preventDefault(); });
  await openDialog({ title: "Exhibit stickers", content, actions: [{ label: "Close", value: "close", variant: "primary" }] });
};
