// Function Module: Code enforcement notice (#949). The notice, each violation with before-and-after photos, the daily
// fines and drafts. Logic in code-enforcement.js.
window.cdeEsc = function cdeEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts a request for more time ("extension"), an appeal and hearing request ("appeal") or the compliance letter ("compliance") */
window.draftCodeEnforcementDoc = function draftCodeEnforcementDoc(which = "compliance", opts = {}) {
  const C = CodeEnforcement, t = C.read(caseData), name = getDocumentContext?.().activeParty?.name || "";
  const where = t.caseNo || t.address || "notice of violation";
  const label = u => journalExhibitLabel?.(u) || "(removed)";
  const [title, html] = which === "extension" ? [`Request for more time: ${where}`, C.extensionHtml(caseData, { name, until: opts.until, reason: opts.reason })]
    : which === "appeal" ? [`Appeal and hearing request: ${where}`, C.appealHtml(caseData, { name })]
    : which === "compliance" ? [`Notice of compliance: ${where}`, C.complianceHtml(caseData, { name, label })] : [];
  if (!title) return { error: "Document is extension, appeal or compliance." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

/** Files photos as exhibits tagged with the violation and links them to it as "before" or "after" */
window.addCodeEnforcementPhotos = async function addCodeEnforcementPhotos(vid, which, files) {
  const C = CodeEnforcement, x = C.read(caseData).items.find(i => i.id === vid);
  if (!x || !files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  for (const ex of added) {
    CaseDocs.addTag(caseData, ex, C.tagOf(x));
    ex.codeViolation = { id: x.id, what: x.what, which, at: new Date().toISOString() };
  }
  C.attachPhotos(caseData, vid, which, added.map(e => journalExhibitUid(e)));
  saveCaseState();
  renderAll();
  return added.length;
};

window.renderCodeEnforcement = function renderCodeEnforcement(wrap) {
  const C = CodeEnforcement, e = cdeEsc, t = C.read(caseData), F = C.fines(caseData);
  const d = (k, l) => `<label>${l} <input type="date" class="field-input" data-cde="${k}" value="${e(t[k])}"></label>`;
  const labels = list => list.map(u => e(journalExhibitLabel?.(u) || "(removed)")).join(", ");
  wrap.innerHTML = `
    <h4 class="cde-first">The notice</h4>
    <div class="cde-grid">
      <label>City or county office <input class="field-input" data-cde="agency" value="${e(t.agency)}" placeholder="City of ... Code Enforcement"></label>
      <label>Case number <input class="field-input" data-cde="caseNo" value="${e(t.caseNo)}"></label>
      <label>Property address <input class="field-input" data-cde="address" value="${e(t.address)}"></label>
      ${d("noticeOn", "Notice dated")}${d("inspectedOn", "Inspected on")}${d("fixBy", "Fix by")}${d("appealBy", "Appeal by")}
      <label>Fine per day ($) <input class="field-input" inputmode="decimal" data-cde="finePerDay" value="${t.finePerDay ? (t.finePerDay / 100).toFixed(2) : ""}"></label>
      ${d("finesFrom", "Fines start (if not the day after fix-by)")}${d("extensionAskedOn", "Asked for more time on")}${d("extendedTo", "Extended to")}${d("hearingOn", "Hearing on")}${d("complianceSentOn", "Compliance letter sent")}${d("resolvedOn", "Case closed on")}
    </div>
    <h4>Violations</h4>
    ${t.items.length ? `<ul class="cde-list">${t.items.map(x => {
      const f = k => `data-cde-item="${e(x.id)}" data-field="${k}"`;
      return `<li class="cde-entry cde-${x.status}" data-id="${e(x.id)}">
        <div class="cde-grid">
          <label class="cde-wide">What it says <input class="field-input" ${f("what")} value="${e(x.what)}"></label>
          <label>Code section <input class="field-input" ${f("code")} value="${e(x.code)}"></label>
          <label>Status <select class="field-input" ${f("status")}>${Object.entries(C.STATUS).map(([k, l]) => `<option value="${k}"${k === x.status ? " selected" : ""}>${e(l)}</option>`).join("")}</select></label>
          ${x.status === "fixed" ? `<label>Fixed on <input type="date" class="field-input" ${f("fixedOn")} value="${e(x.fixedOn)}"></label>` : ""}
          ${x.status === "disputed" ? `<label class="cde-wide">Why it isn't a violation <input class="field-input" ${f("why")} value="${e(x.why)}" placeholder="Permit, exemption, not on my property..."></label>` : ""}
        </div>
        <div class="cde-photos">
          ${["before", "after"].map(w => `<span class="cde-ph"><span>${w === "before" ? "Before" : "After"}: ${x[w].length ? labels(x[w]) : "none"}</span><label class="btn btn-sm">Add ${w} photos<input type="file" accept="image/*" multiple hidden class="cde-files" data-which="${w}" aria-label="${w === "before" ? "Before" : "After"} photos for ${e(x.what)}"></label></span>`).join("")}
          <button type="button" class="btn btn-sm" data-cde-remove aria-label="Remove ${e(x.what)}">Remove</button>
        </div></li>`;
    }).join("")}</ul>` : ""}
    <div class="cde-add"><input class="field-input" data-new-cde="what" placeholder="Tall grass, junk vehicle, unpermitted shed..." aria-label="New violation"><input class="field-input" data-new-cde="code" placeholder="Code section" aria-label="New violation code section"><button type="button" class="btn" data-cde-add>Add violation</button></div>
    <div class="cde-info"><p>${t.items.filter(x => x.status === "open").length} to fix · ${t.items.filter(x => x.status === "fixed").length} fixed · ${t.items.filter(x => x.status === "disputed").length} disputed${t.finePerDay ? ` · Fines ${F.days ? `<strong>${e(C.money(F.total))}</strong> over ${F.days} day${F.days === 1 ? "" : "s"}` : "not started"}${F.running ? " and running" : ""}` : ""}</p></div>
    <div class="cde-actions"><button type="button" class="btn btn-primary" data-cde-doc="compliance">Draft: compliance letter</button><button type="button" class="btn" data-cde-doc="extension">Draft: request for more time</button><button type="button" class="btn" data-cde-doc="appeal">Draft: appeal and hearing request</button></div>
    <div class="cde-links"><button type="button" class="btn-link" data-cde-open="hoa">HOA dispute</button><button type="button" class="btn-link" data-cde-open="neighbor">Neighbor dispute</button><button type="button" class="btn-link" data-cde-open="deadlines">Deadlines</button></div>
    <div class="cde-warn">${C.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openCodeEnforcement = async function openCodeEnforcement() {
  const C = CodeEnforcement, wrap = document.createElement("div");
  wrap.className = "code-enforcement";
  const draw = () => renderCodeEnforcement(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  draw();
  wrap.addEventListener("change", async ev => {
    const x = ev.target;
    if (x.matches(".cde-files")) {
      const id = x.closest(".cde-entry").dataset.id, n = await addCodeEnforcementPhotos(id, x.dataset.which, x.files);
      notify(`Added ${n} ${x.dataset.which} photo${n === 1 ? "" : "s"}.`, "info");
      draw(); return;
    }
    if (x.dataset.cde) done(C.set(caseData, { [x.dataset.cde]: x.value }));
    else if (x.dataset.cdeItem) { if (x.dataset.field === "what" && !x.value.trim()) return; done(C.updateItem(caseData, x.dataset.cdeItem, { [x.dataset.field]: x.value })); }
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    const id = b.closest(".cde-entry")?.dataset.id;
    if ("cdeAdd" in b.dataset) { const f = {}; wrap.querySelectorAll("[data-new-cde]").forEach(i => { f[i.dataset.newCde] = i.value; }); done(C.addItem(caseData, f)); }
    else if ("cdeRemove" in b.dataset) done(C.removeItem(caseData, id));
    else if (b.dataset.cdeDoc) { const r = draftCodeEnforcementDoc(b.dataset.cdeDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.cdeOpen) { wrap.closest("dialog")?.close(); ({ hoa: () => openHoaDispute?.(), neighbor: () => openNeighborDispute?.(), deadlines: () => openDeadlines?.() })[b.dataset.cdeOpen]?.(); }
  });
  await openDialog({ title: "Code enforcement notice", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
