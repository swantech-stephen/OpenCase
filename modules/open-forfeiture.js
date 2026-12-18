// Function Module: Property seized by police (#989). The seizure, items, notice and claim deadline, criminal case,
// proof of ownership, documents (exhibits) and drafts. Logic in forfeiture.js.
window.frfEsc = function frfEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts a claim of ownership ("claim"), a request for return ("return") or a hardship release request ("hardship") */
window.draftForfeitureDoc = function draftForfeitureDoc(which = "claim") {
  const F = Forfeiture, name = getDocumentContext?.().activeParty?.name || "";
  const [title, html] = which === "claim" ? ["Claim to seized property", F.claimHtml(caseData, { name })]
    : which === "return" ? ["Request for return of property", F.returnHtml(caseData, { name })]
    : which === "hardship" ? ["Hardship release request", F.hardshipHtml(caseData, { name })] : [];
  if (!title) return { error: "Document is claim, return or hardship." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

/** Files the seizure receipt, the notice, titles, bank records and pay stubs as exhibits tagged forfeiture */
window.addForfeitureDocs = async function addForfeitureDocs(files) {
  const F = Forfeiture;
  if (!files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  const agency = F.read(caseData).agency;
  for (const ex of added) { CaseDocs.addTag(caseData, ex, F.TAG); ex.forfeiture = { agency, at: new Date().toISOString() }; }
  F.attachDocs(caseData, added.map(e => journalExhibitUid(e)));
  saveCaseState();
  renderAll();
  return added.length;
};

window.renderForfeiture = function renderForfeiture(wrap) {
  const F = Forfeiture, e = frfEsc, t = F.read(caseData), A = F.analysis(caseData);
  const txt = (k, l, ph = "") => `<label>${l} <input class="field-input" data-frf="${k}" value="${e(t[k])}"${ph ? ` placeholder="${e(ph)}"` : ""}></label>`;
  const area = (k, l, ph) => `<label class="frf-wide">${l} <textarea class="field-input" rows="2" data-frf="${k}" placeholder="${e(ph)}">${e(t[k])}</textarea></label>`;
  const d = (k, l) => `<label>${l} <input type="date" class="field-input" data-frf="${k}" value="${e(t[k])}"></label>`;
  const opts = (map, v) => Object.entries(map).map(([k, x]) => `<option value="${k}"${k === v ? " selected" : ""}>${e(x)}</option>`).join("");
  const sel = (k, l, map) => `<label>${l} <select class="field-input" data-frf="${k}">${opts(map, t[k])}</select></label>`;
  const row = x => `<li class="frf-item"><div class="frf-item-head"><strong>${e(x.id)} · ${e(x.what)}</strong><button type="button" class="btn btn-sm" data-frf-del="${e(x.id)}" aria-label="Remove ${e(x.id)}">Remove</button></div>
      <div class="frf-grid"><label>Kind <select class="field-input" data-frf-item="${e(x.id)}" data-k="kind">${opts(F.KINDS, x.kind)}</select></label>
      <label>Value ($) <input class="field-input" inputmode="decimal" data-frf-item="${e(x.id)}" data-k="value" value="${x.value ? (x.value / 100).toFixed(2) : ""}"></label>
      <label>Whose <select class="field-input" data-frf-item="${e(x.id)}" data-k="owner">${opts(F.OWNERS, x.owner)}</select></label>
      <label>Returned on <input type="date" class="field-input" data-frf-item="${e(x.id)}" data-k="returnedOn" value="${e(x.returnedOn)}"></label></div></li>`;
  wrap.innerHTML = `
    <h4 class="frf-first">The seizure</h4>
    <div class="frf-grid">${txt("agency", "Agency", "County sheriff")}${txt("caseNo", "Case or receipt number")}${d("seizedOn", "Seized on")}${txt("place", "Where", "Traffic stop on I-75")}${sel("charged", "Criminal charges", F.CHARGED)}${sel("federal", "State or federal", F.FEDERAL)}</div>
    <h4>What they took</h4>
    <ul class="frf-list">${t.items.map(row).join("") || `<li class="frf-empty">Nothing listed yet.</li>`}</ul>
    <div class="frf-add"><input class="field-input" id="frfWhat" placeholder="$4,200 in cash" aria-label="Item taken"><select class="field-input" id="frfKind" aria-label="Item kind">${opts(F.KINDS, "cash")}</select><button type="button" class="btn btn-sm" data-frf-act="item">Add</button></div>
    ${A.value ? `<p class="frf-total">About <strong>${e(F.money(A.value))}</strong> still held (${A.held} item${A.held === 1 ? "" : "s"})</p>` : ""}
    <h4>Notice and claim</h4>
    <div class="frf-grid">${sel("noticeHow", "Notice", F.HOW)}${d("noticeOn", "Notice dated")}<label>Days to file a claim <input class="field-input" inputmode="numeric" data-frf="claimDays" value="${t.claimDays || ""}" placeholder="${A.claimDays}"></label>${d("claimFiledOn", "Claim filed")}${d("hearingOn", "Hearing date")}</div>
    ${A.claimBy ? `<p class="frf-total">File the claim by <strong>${e(A.claimBy)}</strong>${t.claimDays ? "" : " (estimate; the notice states the deadline)"}</p>` : ""}
    <h4>Your proof</h4>
    <div class="frf-grid">${area("source", "Where it came from", "Withdrew $4,000 from my credit union on May 2 to buy a used truck")}${area("innocent", "Didn't know of any wrongdoing (for an owner who lent it)", "I lent my car to my nephew to get to work")}${area("hardship", "Hardship while it's held", "It's my only way to get to work")}</div>
    <div class="frf-docs"><span>${t.docs.length ? `<strong>Documents: ${t.docs.map(u => e(journalExhibitLabel?.(u) || "(removed)")).join(", ")}</strong>` : "Add the receipt or inventory, the notice, titles, bank records and pay stubs."}</span>
      <label class="btn btn-sm">Add documents<input type="file" multiple hidden class="frf-files" aria-label="Forfeiture documents"></label></div>
    <div class="frf-actions"><button type="button" class="btn btn-primary" data-frf-doc="claim">Draft: claim</button><button type="button" class="btn" data-frf-doc="return">Draft: ask for it back</button><button type="button" class="btn" data-frf-doc="hardship">Draft: hardship release</button></div>
    <div class="frf-links"><button type="button" class="btn-link" data-frf-open="police">Police misconduct</button><button type="button" class="btn-link" data-frf-open="custody">Custody and authentication</button><button type="button" class="btn-link" data-frf-open="consult">Lawyer consult packet</button><button type="button" class="btn-link" data-frf-open="deadlines">Deadlines</button></div>
    <div class="frf-warn">${F.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openForfeiture = async function openForfeiture() {
  const F = Forfeiture, wrap = document.createElement("div");
  wrap.className = "forfeiture";
  const draw = () => renderForfeiture(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  draw();
  wrap.addEventListener("change", async ev => {
    const x = ev.target;
    if (x.matches(".frf-files")) { const n = await addForfeitureDocs(x.files); notify(`Added ${n} file${n === 1 ? "" : "s"}.`, "info"); draw(); return; }
    if (x.dataset.frfItem) done(F.updateItem(caseData, x.dataset.frfItem, { [x.dataset.k]: x.value }));
    else if (x.dataset.frf) done(F.set(caseData, { [x.dataset.frf]: x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.frfAct === "item") done(F.addItem(caseData, { what: wrap.querySelector("#frfWhat").value, kind: wrap.querySelector("#frfKind").value }));
    else if (b.dataset.frfDel) done(F.removeItem(caseData, b.dataset.frfDel));
    else if (b.dataset.frfDoc) { const r = draftForfeitureDoc(b.dataset.frfDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.frfOpen) { wrap.closest("dialog")?.close(); ({ police: () => openPoliceMisconduct?.(), custody: () => openCustody?.(), consult: () => openConsultPacket?.(), deadlines: () => openDeadlines?.() })[b.dataset.frfOpen]?.(); }
  });
  await openDialog({ title: "Property seized by police", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
