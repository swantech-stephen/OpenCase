// Function Module: Car lease end charges (#1021). The lease and the return, the final bill line by line with flags,
// documents (exhibits) and drafts. Logic in car-lease-end.js.
window.clnEsc = function clnEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts a line-by-line dispute ("dispute"), a request for the inspection report ("report") or an attorney general complaint ("ag") */
window.draftCarLeaseEndDoc = function draftCarLeaseEndDoc(which = "dispute") {
  const L = CarLeaseEnd, t = L.read(caseData), name = getDocumentContext?.().activeParty?.name || "", lessor = t.lessor || "lessor";
  const [title, html] = which === "dispute" ? [`Lease-end charge dispute: ${lessor}`, L.disputeHtml(caseData, { name })]
    : which === "report" ? [`Inspection report request: ${lessor}`, L.reportHtml(caseData, { name })]
    : which === "ag" ? [`Attorney general complaint: ${lessor} lease-end charges`, L.agHtml(caseData, { name })] : [];
  if (!title) return { error: "Document is dispute, report or ag." };
  if (which !== "report" && !t.charges.some(x => x.status === "open")) return { error: "Add the charges you dispute first." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

/** Files the lease, the inspection report, the final bill and turn-in photos as exhibits tagged car-lease-end */
window.addCarLeaseEndDocs = async function addCarLeaseEndDocs(files) {
  const L = CarLeaseEnd;
  if (!files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  const lessor = L.read(caseData).lessor;
  for (const ex of added) { CaseDocs.addTag(caseData, ex, L.TAG); ex.carLeaseEnd = { lessor, at: new Date().toISOString() }; }
  L.attachDocs(caseData, added.map(e => journalExhibitUid(e)));
  saveCaseState();
  renderAll();
  return added.length;
};

window.renderCarLeaseEnd = function renderCarLeaseEnd(wrap) {
  const L = CarLeaseEnd, e = clnEsc, t = L.read(caseData), A = L.analysis(caseData);
  const opts = (map, cur) => Object.entries(map).map(([v, x]) => `<option value="${v}"${v === cur ? " selected" : ""}>${e(x)}</option>`).join("");
  const inp = (k, l, type = "text", val = t[k]) => `<label class="cln-mini">${l}<input${type === "date" ? ' type="date"' : type === "num" ? ' inputmode="decimal"' : ""} class="field-input" data-cln="${k}" value="${e(val || "")}"></label>`;
  const chk = (k, l) => `<label class="cln-check"><input type="checkbox" data-cln="${k}"${t[k] ? " checked" : ""}> ${l}</label>`;
  const flag = (on, s) => (on ? ` <em class="cln-near">${s}</em>` : "");
  wrap.innerHTML = `
    <div class="cln-fields">${inp("lessor", "Lessor")}${inp("vin", "VIN")}${inp("allowedMiles", "Miles allowed (whole lease)", "num")}${inp("perMile", "Rate per extra mile ($)", "num", t.perMile ? (t.perMile / 100).toFixed(2) : "")}
      ${inp("startMiles", "Odometer at start", "num")}${inp("returnMiles", "Odometer at return", "num")}${inp("returnedOn", "Returned on", "date")}${inp("inspectedOn", "Pre-return inspection", "date")}
      ${inp("billOn", "Final bill date", "date")}${inp("disputeOn", "Disputed on", "date")}${chk("gotReport", "Got the inspection report")}${chk("stayed", "Bought the car or leased again with them")}</div>
    ${t.returnMiles && t.allowedMiles && t.perMile ? `<p class="cln-total">${e(A.driven.toLocaleString("en-US"))} miles driven, ${e(A.overMiles.toLocaleString("en-US"))} over: <strong>${e(L.money(A.mileageDue))}</strong> by the odometer${A.mileageBilled ? `; billed ${e(L.money(A.mileageBilled))}` : ""}${flag(A.mileageOver, "mileage overbilled")}</p>` : ""}
    <h4 class="cln-first">Final bill</h4>
    <ul class="cln-list">${t.charges.map(x => `<li><div class="cln-row"><span><strong>${e(x.id)}</strong> ${e(L.KINDS[x.kind])}${x.item ? `: ${e(x.item)}` : ""}, ${e(L.money(x.amount))}${flag(A.normalWear.includes(x.id), "normal wear")}${flag(A.noPhoto.includes(x.id), "no photo")}${flag(A.dispoWaive.includes(x.id), "often waived")}${flag(x.kind === "mileage" && A.mileageOver, "doesn't match odometer")}</span><button type="button" class="btn btn-sm" data-cln-del="${e(x.id)}" aria-label="Remove ${e(x.id)}">Remove</button></div>
      <div class="cln-fields">${x.kind === "wear" ? `<label class="cln-mini">Wear guide<select class="field-input" data-cln-id="${e(x.id)}" data-cln-field="inGuide">${opts(L.IN_GUIDE, x.inGuide)}</select></label><label class="cln-check"><input type="checkbox" data-cln-id="${e(x.id)}" data-cln-field="photo"${x.photo ? " checked" : ""}> Photo provided</label>` : ""}
        <label class="cln-mini">Status<select class="field-input" data-cln-id="${e(x.id)}" data-cln-field="status">${opts(L.STATUS, x.status)}</select></label></div></li>`).join("") || `<li class="cln-empty">None yet.</li>`}</ul>
    <div class="cln-add"><label class="cln-mini">Charge<select class="field-input" id="clnKind">${opts(L.KINDS, "wear")}</select></label><input class="field-input" id="clnItem" placeholder="What (dent on rear door…)" aria-label="What the charge is for">
      <input class="field-input cln-short" id="clnAmount" inputmode="decimal" placeholder="Amount $" aria-label="Charge amount"><button type="button" class="btn btn-sm" data-cln-act="charge">Add</button></div>
    ${A.disputed ? `<p class="cln-next">Disputed or unpaid: ${e(L.money(A.disputed))}${A.disputeBy && !t.disputeOn ? `; dispute by ${e(A.disputeBy)}` : ""}${flag(A.overdue, "no answer in 30 days")}</p>` : ""}
    <div class="cln-docs"><span>${t.docs.length ? `<strong>Documents: ${t.docs.map(u => e(journalExhibitLabel?.(u) || "(removed)")).join(", ")}</strong>` : "Add the lease, the wear guide, the inspection report, the final bill and your turn-in photos and video."}</span>
      <label class="btn btn-sm">Add documents<input type="file" multiple hidden class="cln-files" aria-label="Lease documents"></label></div>
    <div class="cln-actions"><button type="button" class="btn btn-primary" data-cln-doc="dispute">Draft: dispute the charges</button><button type="button" class="btn${A.noReport ? " btn-primary" : ""}" data-cln-doc="report">Draft: ask for the inspection report</button><button type="button" class="btn${A.overdue ? " btn-primary" : ""}" data-cln-doc="ag">Draft: attorney general complaint</button></div>
    <div class="cln-links"><button type="button" class="btn-link" data-cln-open="dealer">Car dealer problems</button><button type="button" class="btn-link" data-cln-open="credit">Credit report error</button><button type="button" class="btn-link" data-cln-open="deadlines">Deadlines</button></div>
    <div class="cln-warn">${L.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openCarLeaseEnd = async function openCarLeaseEnd() {
  const L = CarLeaseEnd, wrap = document.createElement("div");
  wrap.className = "car-lease-end";
  const draw = () => renderCarLeaseEnd(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  const v = id => wrap.querySelector(`#${id}`).value;
  const val = x => (x.type === "checkbox" ? x.checked : x.value);
  draw();
  wrap.addEventListener("change", async ev => {
    const x = ev.target;
    if (x.matches(".cln-files")) { const n = await addCarLeaseEndDocs(x.files); notify(`Added ${n} file${n === 1 ? "" : "s"}.`, "info"); draw(); return; }
    if (x.dataset.clnId) done(L.updateCharge(caseData, x.dataset.clnId, { [x.dataset.clnField]: val(x) }));
    else if (x.dataset.cln) done(L.set(caseData, { [x.dataset.cln]: val(x) }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.clnAct === "charge") done(L.addCharge(caseData, { kind: v("clnKind"), item: v("clnItem"), amount: v("clnAmount") }));
    else if (b.dataset.clnDel) done(L.removeCharge(caseData, b.dataset.clnDel));
    else if (b.dataset.clnDoc) { const r = draftCarLeaseEndDoc(b.dataset.clnDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.clnOpen) { wrap.closest("dialog")?.close(); ({ dealer: () => openCarDealer?.(), credit: () => openCreditDispute?.(), deadlines: () => openDeadlines?.() })[b.dataset.clnOpen]?.(); }
  });
  await openDialog({ title: "Car lease end charges", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
