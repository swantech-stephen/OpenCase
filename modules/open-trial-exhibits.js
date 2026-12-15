// Function Module: openTrialExhibits (issue #129)
// Motions & trial → Trial exhibits: pick the exhibits for trial (first time: the ones the chronology and counts cite), numbered
// P-1, P-2 … apart from the working exhibit numbers. Exhibits already numbered keep their numbers; newly picked ones
// go at the end. From here: the trial exhibit list (a draft document) and a zip named by trial number.
window.openTrialExhibits = async function openTrialExhibits() {
  const exhibits = CaseDocs.exhibits(caseData) || [];
  if (!exhibits.length) {
    notify("There are no exhibits yet. Upload documents as evidence first.", "info");
    return;
  }
  const current = TrialExhibits.list(caseData);
  const picked = new Set(current.length ? current.map(t => t.key) : TrialExhibits.suggested(caseData));
  const form = document.createElement("div");
  form.className = "trial-exhibits";
  form.innerHTML = `
    <p class="muted">${current.length
      ? `${current.length} trial exhibit${current.length === 1 ? "" : "s"} so far. Exhibits already numbered keep their numbers; ones you add are numbered after them.`
      : `Ticked: the exhibits the chronology and counts cite. They're numbered ${esc(TrialExhibits.prefix(caseData))}1, ${esc(TrialExhibits.prefix(caseData))}2 … in this order, apart from the working exhibit numbers.`}</p>
    <div class="trial-exhibit-list">
      ${exhibits.map((ex, i) => {
        const key = ProductionExport.keyOf(ex);
        const label = TrialExhibits.labelOf(caseData, ex);
        return `<label class="trial-exhibit-row"><input type="checkbox" data-trial="${i}"${picked.has(key) ? " checked" : ""}>
          <span class="trial-exhibit-label">${label ? esc(label) : "–"}</span> <strong>${esc(ex.id)}</strong>
          <span class="muted">${esc(ex.userDescription || ProductionExport.sourceOf(ex))}</span></label>`;
      }).join("")}
    </div>`;
  const choice = await openDialog({
    title: "Trial exhibits",
    content: form,
    actions: [
      { label: "Cancel", value: "cancel" },
      { label: "Download zip", value: "zip" },
      { label: "Make exhibit list", value: "list" },
      { label: "Save", value: "save", variant: "primary" }
    ]
  });
  if (!choice) return;
  const ticked = [...form.querySelectorAll("input[data-trial]")].filter(b => b.checked).map(b => ProductionExport.keyOf(exhibits[Number(b.dataset.trial)]));
  const keep = current.map(t => t.key).filter(k => ticked.includes(k));
  const list = TrialExhibits.set(caseData, [...keep, ...ticked.filter(k => !keep.includes(k))]);
  saveCaseState();
  renderAll();
  if (!list.length) return notify("No exhibits are picked for trial.", "info");
  if (choice === "list") return makeTrialExhibitList();
  if (choice === "zip") return downloadTrialExhibits();
  notify(`${list.length} trial exhibit${list.length === 1 ? "" : "s"}: ${list.map(t => `${t.label} (${t.ex.id})`).join(", ")}.`, "success");
};

/** The trial exhibit list as a captioned draft, with Offered, Objection and Admitted columns to fill in at trial */
window.makeTrialExhibitList = function makeTrialExhibitList() {
  const ctx = getDocumentContext();
  const chrome = courtDocumentChrome();
  const title = `${String(ctx.activeRole || "Plaintiff").toUpperCase()}'S TRIAL EXHIBIT LIST`;
  const html = `<div data-template="trial-exhibit-list" style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.6; padding: 20px;">
    ${chrome.courtHeader(ctx)}${chrome.caption(ctx, title)}${chrome.titleBlock(title)}
    <p style="text-indent: 36pt;">${esc(ctx.activeParty || ctx.activeRole || "Plaintiff")} identifies the following exhibits it may offer at trial, and reserves the right to use any exhibit listed by any other party.</p>
    ${TrialExhibits.listHtml(caseData)}
    ${chrome.signatureBlock(ctx)}${chrome.certificateOfService(ctx, title)}
  </div>`;
  createDraft("trial-exhibit-list", "Trial Exhibit List", html);
};

/** A zip of the trial exhibits named by trial number: the originals where stored, else a PDF of the pages */
window.downloadTrialExhibits = async function downloadTrialExhibits() {
  if (typeof fflate === "undefined") return notify("The zip library didn't load. Check your connection and reload the page.", "error");
  const plan = new Map(ProductionExport.plan(caseData).map(e => [ProductionExport.keyOf(e.ex), e]));
  const files = {};
  const stats = { textPages: 0, pageCount: 0, fellBack: [], unstamped: [] };
  notify("Gathering the trial exhibits…", "info");
  for (const t of TrialExhibits.list(caseData)) {
    const entry = plan.get(t.key);
    if (!entry) continue;
    const privilege = entry.ex.privilege;
    delete entry.ex.privilege; // a trial exhibit is the document itself, never a withheld slip sheet
    try {
      const made = await productionFiles(entry, "originals", stats);
      made.forEach(f => { files[TrialExhibits.fileName(t.label, f.name)] = [f.bytes, { level: f.level }]; });
    } finally {
      if (privilege) entry.ex.privilege = privilege;
    }
  }
  const zip = fflate.zipSync(files, { level: 6 });
  const caseNumber = String(caseData.caseInfo?.caseNumber || "").replace(/[^\w.-]+/g, "_");
  const a = Object.assign(document.createElement("a"), {
    href: URL.createObjectURL(new Blob([zip], { type: "application/zip" })),
    download: `trial-exhibits-${caseNumber ? `${caseNumber}-` : ""}${new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10)}.zip`
  });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  notify(`Downloaded ${Object.keys(files).length} trial exhibit file${Object.keys(files).length === 1 ? "" : "s"}.${stats.fellBack.length ? ` No stored original for ${stats.fellBack.join(", ")}, so a PDF of the pages is included instead.` : ""}`, "success");
};
