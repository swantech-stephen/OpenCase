// Function Module: Pesticide application records (#1097). The applicator and certification, each application, what a
// record is missing, re-entry and harvest intervals, and a printable record sheet. Logic in pesticide-records.js.
window.paEsc = function paEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Puts the record sheet (optionally for a date range or one field) into a draft for printing */
window.draftPesticideSheet = function draftPesticideSheet(opts = {}) {
  const name = getDocumentContext?.().activeParty?.name || "";
  const html = PesticideRecords.sheetHtml(caseData, { ...opts, name });
  const title = `Pesticide application records${opts.from || opts.to ? ` ${opts.from || ""}–${opts.to || ""}` : ""}`;
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 11pt; color: #000; line-height: 1.4; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.addPesticideDocs = async function addPesticideDocs(files) {
  if (!files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  for (const ex of added) CaseDocs.addTag(caseData, ex, PesticideRecords.TAG);
  saveCaseState(); renderAll();
  return added.length;
};

window.renderPesticideRecords = function renderPesticideRecords(wrap, pick) {
  const P = PesticideRecords, e = paEsc, t = P.read(caseData), A = P.analysis(caseData), x = t.applications.find(y => y.id === pick);
  const fields = window.FarmLogs && caseData.farm ? FarmLogs.state(caseData).fields : [];
  const fieldOpts = v => `<option value="">(not a listed field)</option>` + fields.map(f => `<option value="${e(f.id)}"${f.id === v ? " selected" : ""}>${e(f.name)}</option>`).join("");
  const docs = CaseDocs.exhibits(caseData).filter(ex => (ex.tags || []).includes(P.TAG));
  const apps = t.applications.slice().sort((a, b) => (b.on + b.time).localeCompare(a.on + a.time));
  let editor = "";
  if (x) {
    const f = (k, l, type = "text", ph = "") => `<label>${l} <input ${type === "date" ? 'type="date"' : type === "time" ? 'type="time"' : type === "num" ? 'inputmode="decimal"' : ""} class="field-input" data-pal="${k}" value="${e(x[k] || "")}"${ph ? ` placeholder="${ph}"` : ""}></label>`;
    const iv = P.intervals(x), miss = A.missing[x.id] || [];
    editor = `<div class="pa-editor">
      <div class="pa-grid">${f("product", "Product")}${f("epaReg", "EPA reg. no.", "text", "100-497")}${f("on", "Date", "date")}${f("time", "Time", "time")}
        <label>Field <select class="field-input" data-pal="fieldId">${fieldOpts(x.fieldId)}</select></label>${f("crop", "Crop or site")}${f("rate", "Rate", "text", "1 qt/ac")}${f("total", "Total applied", "text", "15 gal")}
        ${f("acres", "Area (acres)", "num")}${f("wind", "Wind", "text", "5 mph SW")}${f("temp", "Temperature", "text", "78°F")}${f("weather", "Weather", "text", "clear")}
        ${f("applicator", "Applicator (if not the default)")}${f("certNumber", "Cert. no. (if not the default)")}${f("reiHours", "Re-entry interval (hours)", "num")}${f("phiDays", "Pre-harvest interval (days)", "num")}
        <label class="pa-check"><input type="checkbox" data-pal-rup${x.restricted ? " checked" : ""}> Restricted-use product</label></div>
      <p class="pa-summary">${miss.length ? `Missing: <strong>${e(miss.join(", "))}</strong>` : "Record complete."}${iv.reentry ? ` · Re-entry after ${e(iv.reentry)}` : ""}${iv.harvest ? ` · Harvest on or after ${e(iv.harvest)}` : ""}</p>
      <div class="pa-actions"><button type="button" class="btn btn-sm" data-pa-del="${e(x.id)}">Remove application</button></div>
    </div>`;
  }
  wrap.innerHTML = `
    <p class="field-hint">Enter what your product label and your state require. This keeps the records; it doesn't say what to apply.</p>
    <div class="pa-grid"><label>Certified applicator <input class="field-input" data-pa="applicator" value="${e(t.applicator)}"></label><label>Certification number <input class="field-input" data-pa="certNumber" value="${e(t.certNumber)}"></label><label>Certification expires <input type="date" class="field-input" data-pa="certExpires" value="${e(t.certExpires)}"></label></div>
    <h4>Applications</h4>
    <ul class="pa-list">${apps.map(a => `<li class="${a.id === pick ? "pa-picked" : ""}${A.missing[a.id] ? " pa-flagged" : ""}"><button type="button" class="btn-link" data-pa-pick="${e(a.id)}">${e(a.on)} · ${e(a.product)}</button><span>${e(fields.find(f => f.id === a.fieldId)?.name || a.crop)}${a.restricted ? " · RUP" : ""}${A.missing[a.id] ? " · incomplete" : ""}</span></li>`).join("") || `<li class="pa-empty">None yet.</li>`}</ul>
    <div class="pa-add"><input type="date" class="field-input" id="paOn" aria-label="Applied on"><input class="field-input" id="paProduct" placeholder="Product" aria-label="Product applied"><select class="field-input" id="paField" aria-label="Field applied">${fieldOpts("")}</select><button type="button" class="btn btn-sm" data-pa-act="add">Add application</button></div>
    ${editor}
    <div class="pa-sheet"><label>From <input type="date" class="field-input" id="paFrom"></label><label>To <input type="date" class="field-input" id="paTo"></label><label>Field <select class="field-input" id="paSheetField">${fieldOpts("").replace("(not a listed field)", "All fields")}</select></label><button type="button" class="btn btn-primary" data-pa-act="sheet">Print record sheet</button></div>
    <div class="pa-docs"><span>${docs.length ? `<strong>Documents: ${docs.map(d => e(d.id)).join(", ")}</strong>` : "Add labels, safety data sheets, the certification card and invoices."}</span><label class="btn btn-sm">Add documents<input type="file" multiple hidden class="pa-files" aria-label="Pesticide documents"></label></div>
    <div class="pa-warn">${P.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openPesticideRecords = async function openPesticideRecords() {
  const P = PesticideRecords, wrap = document.createElement("div");
  wrap.className = "pesticide-records";
  let pick = "";
  const draw = () => renderPesticideRecords(wrap, pick);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return false; } saveCaseState(); draw(); return true; };
  draw();
  wrap.addEventListener("change", async ev => {
    const x = ev.target;
    if (x.matches(".pa-files")) { const n = await addPesticideDocs(x.files); notify(`Added ${n} file${n === 1 ? "" : "s"}.`, "info"); draw(); return; }
    if ("palRup" in x.dataset) done(P.updateApplication(caseData, pick, { restricted: x.checked }));
    else if (x.dataset.pal) done(P.updateApplication(caseData, pick, { [x.dataset.pal]: x.value }));
    else if (x.dataset.pa) done(P.set(caseData, { [x.dataset.pa]: x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    const v = id => wrap.querySelector(`#${id}`).value;
    if (b.dataset.paAct === "add") { const r = P.addApplication(caseData, { on: v("paOn"), product: v("paProduct"), fieldId: v("paField") }); if (r.application) pick = r.application.id; done(r); }
    else if (b.dataset.paAct === "sheet") { const r = draftPesticideSheet({ from: v("paFrom"), to: v("paTo"), fieldId: v("paSheetField") }); notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.paPick) { pick = b.dataset.paPick; draw(); }
    else if (b.dataset.paDel) { if (done(P.remove(caseData, b.dataset.paDel))) { pick = ""; draw(); } }
  });
  await openDialog({ title: "Pesticide records", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
