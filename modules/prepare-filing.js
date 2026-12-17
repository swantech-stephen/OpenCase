// Function Module: prepareFiling — "Prepare for filing" in the document editor (issue #219): checks the document,
// lets you pick the exhibits to attach, and has the server build one bookmarked, page-numbered PDF (split under the
// court's size limit), with a cover sheet before each exhibit.

/** The exhibit's pages as the server takes them: its original PDF/picture when there is one, else page images */
window.filingExhibitPayload = function filingExhibitPayload(ex, index) {
  const label = ex.id || `Exhibit ${index + 1}`;
  const pages = Array.isArray(ex.pages) ? ex.pages : [];
  const original = originalsOf(ex).find(o => /pdf|jpe?g|png/i.test(`${o.type || ""} ${o.name || ""}`));
  const textOf = p => String(p?.rawText || p?.ocrText || p?.text || "");
  return {
    label,
    title: String(ex.description || ex.name || ex.title || "").slice(0, 200),
    originalId: original ? original.id : null,
    text: pages.map(textOf).join("\n\n").slice(0, 200000),
    pages: original ? [] : pages.filter(p => typeof p?.imageBase64 === "string" && p.imageBase64.startsWith("data:image/"))
      .map(p => ({ image: p.imageBase64, text: textOf(p) }))
  };
};

window.prepareFiling = async function prepareFiling() {
  flushActiveDraft();
  const paper = document.getElementById("pleadingPaper");
  const draft = (caseData.drafts || []).find(d => d.id === activeDraftId) || {};
  const title = draft.title || "Filing";
  const text = paper.innerText || "";
  const exhibits = CaseDocs.exhibits(caseData);
  const ids = exhibits.map((ex, i) => ex.id || `Exhibit ${i + 1}`);
  const cited = new Set(FilingPackage.citedExhibits(text, ids));
  const profile = FilingPackage.profileOf(caseData);
  const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const next = CalendarExport.events(caseData).find(e => e.date >= today);
  const checks = FilingPackage.checks(text, { caseData, title, draft });
  const e = s => String(s ?? "").replace(/[<&>"]/g, c => ({ "<": "&lt;", "&": "&amp;", ">": "&gt;", '"': "&quot;" }[c]));

  const box = document.createElement("div");
  box.className = "filing-dialog";
  box.innerHTML = `
    <h3>Checks</h3>
    <ul class="filing-checks">
      ${checks.map(c => `<li class="${c.ok ? "is-ok" : "is-missing"}"><span aria-hidden="true">${c.ok ? "✓" : "!"}</span> <strong>${e(c.label)}</strong>${c.ok ? "" : ` <span class="filing-detail">— missing. ${e(c.detail)}</span>`}</li>`).join("")}
    </ul>
    <h3>Exhibits to attach</h3>
    ${exhibits.length ? `<p class="filing-detail">Exhibits cited in the document are ticked. Each one gets a cover sheet and a bookmark.</p>
    <ul class="filing-exhibits">
      ${exhibits.map((ex, i) => {
        const p = filingExhibitPayload(ex, i);
        const usable = p.originalId || p.pages.length;
        return `<li><label><input type="checkbox" data-ex="${i}" ${cited.has(ids[i]) && usable ? "checked" : ""} ${usable ? "" : "disabled"}>
          <strong>${e(ids[i])}</strong> ${e(p.title)}${usable ? (p.originalId ? "" : ` <span class="filing-detail">(page images)</span>`) : ` <span class="filing-detail">— no PDF, picture or page image</span>`}</label></li>`;
      }).join("")}
    </ul>` : `<p class="filing-detail">No exhibits in the case.</p>`}
    <h3>Format</h3>
    <label class="filing-row">Size limit per file <input type="number" min="1" max="500" step="1" id="filingMaxMB" value="${e(profile.maxMB)}"> MB</label>
    <label class="filing-row"><input type="checkbox" id="filingPageNumbers" ${profile.pageNumbers ? "checked" : ""}> Number every page</label>
    <label class="filing-row"><input type="checkbox" id="filingPdfa" ${profile.pdfa ? "checked" : ""}> PDF/A (archival format many e-filing systems ask for)</label>
    <p class="filing-detail">The size limit is a cautious default. Check your court's e-filing rules; it's saved for this case.</p>
    <h3>Before you file, confirm</h3>
    <ul class="filing-manual">${FilingPackage.manualChecks(caseData, { nextDeadline: next }).map(m => `<li>${e(m)}</li>`).join("")}</ul>
    <p class="filing-status" role="status"></p>`;

  const choice = await openDialog({ title: `Prepare for filing: ${title}`, content: box,
    actions: [{ label: "Cancel", value: "cancel" }, { label: "Build filing PDF", value: "build", variant: "primary" }] });
  if (choice !== "build") return;

  const maxMB = Math.min(500, Math.max(1, Number(box.querySelector("#filingMaxMB").value) || profile.maxMB));
  caseData.filingProfile = { ...profile, maxMB, pageNumbers: box.querySelector("#filingPageNumbers").checked, pdfa: box.querySelector("#filingPdfa").checked };
  saveCaseState();
  const chosen = [...box.querySelectorAll("input[data-ex]:checked")].map(i => filingExhibitPayload(exhibits[Number(i.dataset.ex)], Number(i.dataset.ex)));
  const info = caseData.caseInfo || {};
  const caption = [info.caseTitle || info.title || "", info.caseNumber ? `Case No. ${info.caseNumber}` : ""].filter(Boolean).join(" · ");

  notify("Building the filing PDF…", "info");
  let data;
  try {
    const res = await fetch("/api/filing/package", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ html: pleadingPrintHtml(paper, title), title, caption, maxMB, pageNumbers: caseData.filingProfile.pageNumbers,
        pdfa: caseData.filingProfile.pdfa, coverSheets: true, exhibits: chosen }) });
    data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `The server answered ${res.status}.`);
  } catch (err) {
    notify(`Couldn't prepare the filing: ${err.message}`, "error");
    return;
  }

  const base = `${title}${info.caseNumber ? ` - ${info.caseNumber}` : ""}`.replace(/[\\/:*?"<>|]+/g, "_").slice(0, 120);
  const bytes = b64 => Uint8Array.from(atob(b64), c => c.charCodeAt(0));
  let blob, name;
  if (data.parts.length === 1) {
    blob = new Blob([bytes(data.parts[0].pdf)], { type: "application/pdf" });
    name = `${base}.pdf`;
  } else {
    const files = {};
    data.parts.forEach((p, i) => { files[`${base} - part ${i + 1} of ${data.parts.length}.pdf`] = bytes(p.pdf); });
    blob = new Blob([fflate.zipSync(files, { level: 0 })], { type: "application/zip" });
    name = `${base}.zip`;
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  const pages = data.parts.reduce((n, p) => n + p.pages, 0);
  notify(data.parts.length === 1
    ? `Filing PDF ready: ${pages} pages, ${(data.parts[0].size / 1048576).toFixed(1)} MB.`
    : `Filing split into ${data.parts.length} PDFs to stay under ${data.limitMB} MB each (${pages} pages in all).`, "success");
};
