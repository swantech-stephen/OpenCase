// E-file (issue #282): the document editor's E-file button. Three steps: build the filing PDF (Prepare for
// filing), file it on the court's e-filing site, then attach the file-stamped copy the court sends back. The copy
// is kept as an original (with its SHA-256), its stamp is read (Efiling.parseStamp) and the filing is recorded
// with the case; the draft shows "Filed <date>".

/** The text of a filed copy: a PDF's first two pages and its last (where clerks stamp); "" for other files. */
window.readFiledCopyText = async function readFiledCopyText(file) {
  if (!/pdf$/i.test(file.type || "") && !/\.pdf$/i.test(file.name || "")) return "";
  const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
  const nums = [...new Set([1, 2, pdf.numPages].filter(n => n >= 1 && n <= pdf.numPages))];
  const parts = [];
  for (const n of nums) {
    const page = await pdf.getPage(n);
    const content = await page.getTextContent();
    parts.push(content.items.map(i => i.str).join(" "));
  }
  return parts.join("\n");
};

/** Reads a file-stamped copy's stamp; overrides (filedAt, caseNumber, envelope) win over what was read. */
window.recordFiledCopy = async function recordFiledCopy(file, { draftId = activeDraftId, title = "", overrides = {}, stamp = null } = {}) {
  const read = stamp || Efiling.parseStamp(await readFiledCopyText(file));
  const original = await storeOriginal(file);
  const draft = (caseData.drafts || []).find(d => d.id === draftId);
  const entry = Efiling.record(caseData, {
    draftId: draft ? draft.id : "",
    title: title || (draft && draft.title) || file.name,
    stamp: { ...read, ...Object.fromEntries(Object.entries(overrides).filter(([, v]) => v)) },
    original: original || { name: file.name },
    portal: (caseData.efiling && caseData.efiling.portalUrl) || ""
  });
  saveCaseState();
  if (typeof renderDrafts === "function") renderDrafts();
  logAI("E-filing", `Recorded "${entry.title}" filed ${entry.filedAt || "(no date read)"}${entry.caseNumber ? `, case ${entry.caseNumber}` : ""}`);
  return entry;
};

window.openEfiling = function openEfiling(draftId = activeDraftId) {
  const draft = (caseData.drafts || []).find(d => d.id === draftId) || null;
  const portals = Efiling.portalsFor(caseData);
  const apis = Efiling.list().filter(p => p.kind === "api");
  const content = document.createElement("div");
  content.className = "efiling";
  const filings = () => Efiling.filingsOf(caseData);
  const filingsHtml = () => filings().length ? `<ul class="ef-filings">${filings().map(f => `<li><strong>${esc(f.title)}</strong> · filed ${esc(f.filedAt || "date not read")}${f.caseNumber ? ` · ${esc(f.caseNumber)}` : ""}${f.envelope ? ` · envelope ${esc(f.envelope)}` : ""}</li>`).join("")}</ul>` : "<p class=\"ef-muted\">Nothing recorded as filed yet.</p>";
  content.innerHTML = `
    <ol class="ef-steps">
      <li><strong>Build the filing PDF.</strong> ${draft ? `For <em>${esc(draft.title)}</em>: checks, exhibits with cover sheets, page numbers, PDF/A.` : "Open the document first."}
        <div><button type="button" class="btn" data-ef-build ${draft ? "" : "disabled"}>Prepare for filing</button></div></li>
      <li><strong>File it on the court's e-filing site.</strong> Sign in, start a filing in your case, upload the PDF, pay or ask for a fee waiver, and submit.
        <ul class="ef-portals">${portals.map(p => `<li><a href="${esc(p.url)}" target="_blank" rel="noopener">${esc(p.name)}</a> <span class="ef-muted">${esc(p.note)}</span></li>`).join("") || "<li class=\"ef-muted\">No site known for this court. Ask the clerk, then save it below.</li>"}</ul>
        <label class="ef-row">Your court's e-filing site <input type="url" data-ef-portal placeholder="https://…" value="${esc((caseData.efiling && caseData.efiling.portalUrl) || "")}"></label>
        ${apis.length ? `<div class="ef-row">Or send it through ${apis.map(p => `<button type="button" class="btn" data-ef-api="${esc(p.id)}">${esc(p.name)}</button>`).join(" ")}</div>` : ""}
        <p class="ef-muted">Check the deadline and the service rules: e-filing serves registered parties in many courts, but not always a party without a lawyer.</p></li>
      <li><strong>Attach the file-stamped copy</strong> the court sends back. Its stamp is read and the filing is kept with the case.
        <div><input type="file" accept="application/pdf,.pdf,image/*" data-ef-file aria-label="File-stamped copy"></div>
        <div class="ef-read" data-ef-read hidden>
          <p data-ef-found></p>
          <label class="ef-row">Filed on <input type="date" data-ef-date></label>
          <label class="ef-row">Case number <input type="text" data-ef-case></label>
          <label class="ef-row">Envelope / transaction <input type="text" data-ef-env></label>
          <button type="button" class="btn btn-primary" data-ef-save>Save the filing</button>
        </div></li>
    </ol>
    <h3>Filed</h3>
    <div data-ef-list>${filingsHtml()}</div>
    <p class="ef-status" data-ef-status role="status"></p>`;
  const status = content.querySelector("[data-ef-status]");
  content.querySelector("[data-ef-build]").addEventListener("click", () => prepareFiling());
  content.querySelector("[data-ef-portal]").addEventListener("change", e => {
    caseData.efiling = { ...(caseData.efiling || {}), portalUrl: e.target.value.trim() };
    saveCaseState();
  });
  content.querySelectorAll("[data-ef-api]").forEach(btn => btn.addEventListener("click", async () => {
    const p = Efiling.get(btn.dataset.efApi);
    try { status.textContent = String((await p.submit({ caseData, draft })) || "Sent."); }
    catch (err) { status.textContent = `${p.name}: ${err.message}`; }
  }));
  let file = null, stamp = null;
  const read = content.querySelector("[data-ef-read]");
  content.querySelector("[data-ef-file]").addEventListener("change", async e => {
    file = e.target.files[0] || null;
    if (!file) return;
    status.textContent = "Reading the stamp…";
    try { stamp = Efiling.parseStamp(await readFiledCopyText(file)); }
    catch { stamp = Efiling.parseStamp(""); }
    read.hidden = false;
    content.querySelector("[data-ef-found]").textContent = stamp.found
      ? `Read the stamp: "${stamp.filedText}". Check these before saving.`
      : "No filed date found on it (a scan has no text to read). Enter what the stamp shows.";
    content.querySelector("[data-ef-date]").value = stamp.filedAt;
    content.querySelector("[data-ef-case]").value = stamp.caseNumber;
    content.querySelector("[data-ef-env]").value = stamp.envelope;
    status.textContent = "";
  });
  content.querySelector("[data-ef-save]").addEventListener("click", async e => {
    if (!file) return;
    e.target.disabled = true;
    const entry = await recordFiledCopy(file, { draftId: draft ? draft.id : "", stamp, overrides: {
      filedAt: content.querySelector("[data-ef-date]").value,
      caseNumber: content.querySelector("[data-ef-case]").value.trim(),
      envelope: content.querySelector("[data-ef-env]").value.trim()
    } });
    content.querySelector("[data-ef-list]").innerHTML = filingsHtml();
    read.hidden = true;
    status.textContent = `Saved: ${entry.title}, filed ${entry.filedAt || "(no date)"}.`;
    e.target.disabled = false;
  });
  return openDialog({ title: draft ? `E-file: ${draft.title}` : "E-file", content, actions: [{ label: "Close", value: null }] });
};
