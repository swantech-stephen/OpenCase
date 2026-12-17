// Function Module: Poorly read pages (#616). Lists scanned pages whose OCR text looks wrong, has a model that can
// read images copy each one again, and shows the old and new text side by side to keep or undo. Logic: ocr-quality.js.

const ocrqDocs = () => CaseDocs.all(caseData);

/** A document by its name, label or id */
window.ocrqFindDoc = function ocrqFindDoc(name) {
  if (!name) return null;
  const found = DiscoveryAudit.findDocument?.(caseData, name);
  if (found && found.doc) return found.doc;
  const n = String(name).toLowerCase();
  return ocrqDocs().find(d => [d.id, d.name, d.label].some(v => v && String(v).toLowerCase() === n)) || null;
};

/**
 * Has the model copy one page again. The reading waits beside the page as a suggestion until it's accepted
 * (`accept: true` takes it straight away). { suggestion, accepted } or { error }
 */
window.rereadPage = async function rereadPage(doc, pageNumber, { accept = false, outside = false } = {}) {
  const page = doc && doc.pages && doc.pages[pageNumber - 1];
  if (!page) return { error: `There's no page ${pageNumber}.` };
  if (!/^data:image\//.test(String(page.imageBase64 || ""))) return { error: `Page ${pageNumber} has no picture to read.` };
  if (!window.aiAvailable) return { error: "AI isn't set up. Choose a model that can read images in AI settings." };
  const label = doc.id || doc.name || "document";
  const run = () => streamFetchJSON({
    model: MODEL_NAME, temperature: 0, messages: OcrQuality.buildMessages(page),
    response_format: { type: "json_schema", json_schema: { name: "page_text", strict: true, schema: OcrQuality.SCHEMA } }
  }, `Re-reading ${label}, Pg ${pageNumber}`);
  let reply;
  try {
    reply = await (window.agentPool ? agentPool.run(run, { label: `Re-read ${label}, Pg ${pageNumber}`, group: "reread", outside }) : run());
  } catch (err) {
    return { error: err.message || String(err) };
  }
  const suggestion = OcrQuality.suggest(page, reply && reply.text, { model: typeof activeAiModel === "function" ? activeAiModel() : "" });
  if (!suggestion) return { error: "The new reading wasn't any better, so the page was left as it was." };
  let accepted = false;
  if (accept) { holdCaseHistory?.(`Re-read ${label}, Pg ${pageNumber}`); accepted = OcrQuality.accept(page); }
  saveCaseState();
  return { suggestion, accepted };
};

/** Re-reads every poorly read page (or those of one document) at once, through the shared pool */
window.rereadPoorPages = async function rereadPoorPages({ doc = null, pages = null, accept = false, outside = false } = {}) {
  let list = OcrQuality.poorPages(caseData, { doc }).filter(p => !p.suggestion);
  if (pages && pages.length) list = list.filter(p => pages.includes(p.page));
  const results = await Promise.all(list.map(p => rereadPage(p.doc, p.page, { accept, outside }).then(r => ({ label: p.label, page: p.page, ...r }))));
  renderAll?.();
  return results;
};

/** Keep or drop a suggestion, or undo a re-read: "use", "keep", "undo" */
window.settleReread = function settleReread(doc, pageNumber, choice) {
  const page = doc && doc.pages && doc.pages[pageNumber - 1];
  if (!page) return false;
  const label = doc.id || doc.name || "document";
  holdCaseHistory?.(`${choice === "undo" ? "Undo re-read of" : "Re-read"} ${label}, Pg ${pageNumber}`);
  const ok = choice === "use" ? OcrQuality.accept(page) : choice === "keep" ? OcrQuality.dismiss(page) : choice === "undo" ? OcrQuality.undo(page) : false;
  if (ok) { saveCaseState(); renderAll?.(); }
  return ok;
};

/** The window */
window.openOcrQuality = function openOcrQuality() {
  const box = document.createElement("div");
  box.className = "ocrq-box";
  box.id = "ocrQualityBox";
  const key = r => `${ocrqDocs().indexOf(r.doc)}:${r.page}`;
  const docOf = k => ocrqDocs()[Number(k.split(":")[0])];
  const pageOf = k => Number(k.split(":")[1]);
  const draw = () => {
    const poor = OcrQuality.poorPages(caseData);
    const done = OcrQuality.rereadPages(caseData);
    const waiting = poor.filter(p => !p.suggestion).length;
    const cleaning = PageCleanup.pages(caseData, ocrqDocs());
    box.innerHTML = `
      <p class="field-hint">Scanned pages whose text looks garbled, worst first. A model that can read images copies the page again; you compare and choose. Pick that model under AI settings → Model for each job → Re-read scanned pages.</p>
      <div class="ocrq-row">${waiting > 1 ? `<button type="button" class="btn-action btn-primary" data-ocrq-all>Re-read all ${waiting} pages</button>` : ""}${poor.length > 1 ? `<button type="button" class="btn-action" data-ocrq-clean-all title="Turn, straighten, crop and raise contrast in this browser, then read again with OCR">Clean up all ${poor.length} scans</button>` : ""}<span class="field-hint" id="ocrqStatus" role="status"></span></div>
      ${poor.length ? `<ol class="ocrq-list">${poor.map(r => `
        <li class="ocrq-page" data-ocrq="${key(r)}">
          <div class="ocrq-head"><strong>${esc(r.label)}, Pg ${r.page}</strong> <span class="ocrq-score${r.score < 30 ? " is-bad" : ""}">${r.score}/100</span> <span class="field-hint">${esc(r.reasons.join(" "))}</span></div>
          ${r.suggestion ? `
          <div class="ocrq-compare">
            <div><div class="ocrq-cap">Now</div><pre>${esc(r.text || "(no text)")}</pre></div>
            <div><div class="ocrq-cap">Re-read${r.suggestion.model ? ` by ${esc(r.suggestion.model)}` : ""}</div><pre>${esc(r.suggestion.text)}</pre></div>
          </div>
          <div class="ocrq-row"><button type="button" class="btn-action btn-primary" data-ocrq-do="use">Use the new text</button><button type="button" class="btn-action" data-ocrq-do="keep">Keep the old text</button></div>` : `
          <pre class="ocrq-old">${esc((r.text || "(no text)").slice(0, 400))}</pre>
          <div class="ocrq-row"><button type="button" class="btn-action" data-ocrq-do="read">Re-read this page</button><button type="button" class="btn-action" data-ocrq-do="clean">Clean up the scan</button></div>`}
        </li>`).join("")}</ol>` : `<p>No poorly read pages found.</p>`}
      ${cleaning.waiting.length ? `<h3 class="ocrq-sub">Cleaned-up scans to check (${cleaning.waiting.length})</h3><ul class="ocrq-list">${cleaning.waiting.map(r => `
        <li class="ocrq-page" data-ocrq="${key(r)}"><div class="ocrq-head"><strong>${esc(r.label)}, Pg ${r.page}</strong> <span class="field-hint">${esc(r.suggestion.steps.join(", "))}</span></div>
          <div class="ocrq-row"><button type="button" class="btn-action" data-ocrq-do="clean">Compare</button><button type="button" class="btn-action btn-primary" data-ocrq-do="clean-use">Use the cleaned page</button><button type="button" class="btn-action" data-ocrq-do="clean-keep">Keep the original</button></div></li>`).join("")}</ul>` : ""}
      ${cleaning.done.length ? `<details class="ocrq-done"><summary>Cleaned-up scans (${cleaning.done.length})</summary><ul>${cleaning.done.map(r => `
        <li data-ocrq="${key(r)}">${esc(r.label)}, Pg ${r.page}${r.steps.length ? ` <span class="field-hint">${esc(r.steps.join(", "))}</span>` : ""} <button type="button" class="btn-action" data-ocrq-do="clean-undo">Put the original back</button></li>`).join("")}</ul></details>` : ""}
      ${done.length ? `<details class="ocrq-done"><summary>Re-read pages (${done.length})</summary><ul>${done.map(r => `
        <li data-ocrq="${key(r)}">${esc(r.label)}, Pg ${r.page}${r.model ? ` <span class="field-hint">by ${esc(r.model)}</span>` : ""} <button type="button" class="btn-action" data-ocrq-do="undo">Undo</button></li>`).join("")}</ul></details>` : ""}`;
  };
  const status = t => { const el = box.querySelector("#ocrqStatus"); if (el) el.textContent = t; };
  box.addEventListener("click", async e => {
    if (e.target.closest("[data-ocrq-all]")) {
      e.target.disabled = true; status("Re-reading…");
      const out = await rereadPoorPages();
      draw();
      const bad = out.filter(r => r.error);
      status(`${out.length - bad.length} of ${out.length} page${out.length === 1 ? "" : "s"} re-read${bad.length ? `; ${bad[0].error}` : ""}.`);
      return;
    }
    if (e.target.closest("[data-ocrq-clean-all]")) {
      e.target.disabled = true; status("Cleaning up scans…");
      const out = await cleanUpPoorPages();
      draw();
      const made = out.filter(r => r.suggestion).length, bad = out.filter(r => r.error);
      status(`${made} cleaned-up cop${made === 1 ? "y" : "ies"} to check${bad.length ? `; ${bad[0].error}` : ""}.`);
      return;
    }
    const btn = e.target.closest("[data-ocrq-do]");
    if (!btn) return;
    const k = btn.closest("[data-ocrq]").dataset.ocrq;
    const doc = docOf(k), n = pageOf(k);
    if (btn.dataset.ocrqDo === "read") {
      btn.disabled = true; btn.textContent = "Reading…";
      const out = await rereadPage(doc, n);
      draw();
      if (out.error) status(out.error);
      return;
    }
    const how = btn.dataset.ocrqDo;
    if (how === "clean") { await openPageCleanup(doc, n); draw(); return; }
    if (how.startsWith("clean-")) { settleCleanup(doc, n, how.slice(6)); draw(); return; }
    settleReread(doc, n, how);
    draw();
  });
  draw();
  return openDialog({ title: "Poorly read pages", content: box, actions: [{ label: "Close", value: "close", variant: "primary" }] });
};
