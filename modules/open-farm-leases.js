// Function Module: Farmland leases (#1098). Each lease, the last day for notice to end or change it, rent due and paid,
// duties; notice and receipt drafts. Logic in farm-leases.js.
window.flEsc = function flEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts a notice to end ("end") or change ("change") the lease, or a rent receipt ("receipt", with opts.rent) */
window.draftFarmLeaseDoc = function draftFarmLeaseDoc(id, which = "end", opts = {}) {
  const L = FarmLeases, x = L.read(caseData).leases.find(y => y.id === id); if (!x) return { error: `No lease ${id}.` };
  const name = getDocumentContext?.().activeParty?.name || "";
  let title, html;
  if (which === "end" || which === "change") { title = `Notice to ${which} farm lease: ${x.other}`; html = L.noticeHtml(caseData, id, { name, change: which, terms: opts.terms }); }
  else if (which === "receipt") { if (!x.rents.some(r => r.id === opts.rent)) return { error: "Pick the rent payment for the receipt." }; title = `Rent receipt: ${x.other}`; html = L.receiptHtml(caseData, opts.rent, { name }); }
  else return { error: "Document is end, change or receipt." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.addFarmLeaseDocs = async function addFarmLeaseDocs(files) {
  if (!files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  for (const ex of added) CaseDocs.addTag(caseData, ex, FarmLeases.TAG);
  saveCaseState(); renderAll();
  return added.length;
};

window.renderFarmLeases = function renderFarmLeases(wrap, pick) {
  const L = FarmLeases, e = flEsc, t = L.read(caseData), A = L.analysis(caseData), x = t.leases.find(y => y.id === pick);
  const opts = (map, v) => Object.entries(map).map(([k, l]) => `<option value="${k}"${k === v ? " selected" : ""}>${e(l)}</option>`).join("");
  const docs = CaseDocs.exhibits(caseData).filter(ex => (ex.tags || []).includes(L.TAG));
  let editor = "";
  if (x) {
    const f = (k, l, type = "text", ph = "") => `<label>${l} <input ${type === "date" ? 'type="date"' : type === "num" ? 'inputmode="decimal"' : ""} class="field-input" data-fll="${k}" value="${e(k === "rent" ? (x.rent ? (x.rent / 100).toFixed(2) : "") : x[k] || "")}"${ph ? ` placeholder="${ph}"` : ""}></label>`;
    const fields = window.FarmLogs && caseData.farm ? FarmLogs.state(caseData).fields : [];
    editor = `<div class="fl-editor">
      <div class="fl-grid">${f("other", x.role === "tenant" ? "Landlord" : "Tenant")}${f("otherContact", "Their address, phone or email")}<label>I am <select class="field-input" data-fll="role">${opts(L.ROLES, x.role)}</select></label><label>Kind <select class="field-input" data-fll="kind">${opts(L.KINDS, x.kind)}</select></label>
        ${x.kind === "share" ? f("share", "How the crop and costs are shared") : f("rent", "Rent per acre ($)", "num")}${f("acres", "Acres (if not from the fields)", "num")}
        ${f("yearStart", "Lease year starts (MM-DD)", "text", "03-01")}<label class="fl-check"><input type="checkbox" data-fll-written${x.written ? " checked" : ""}> The lease is written</label>
        ${f("noticeBy", "Notice due by (MM-DD)", "text", "09-01")}${f("noticeDays", "or days before the year starts", "num")}${f("noticeHow", "How notice must be given", "text", "in writing, certified mail")}${f("noticeGivenOn", "Notice given on", "date")}</div>
      ${fields.length ? `<div class="fl-fields"><span>Fields:</span>${fields.map(fl => `<label><input type="checkbox" data-fl-field="${e(fl.id)}"${x.fieldIds.includes(fl.id) ? " checked" : ""}> ${e(fl.name)}</label>`).join("")}</div>` : ""}
      <p class="fl-summary">${A.noticeBy[x.id] ? `Last day for notice: <strong>${e(A.noticeBy[x.id])}</strong> (lease year starts ${e(A.yearStart[x.id])})` : "Enter the lease year start and the notice rule to see the last day for notice."}${A.yearly[x.id] ? ` · Rent ${e(L.money(A.yearly[x.id]))} a year` : ""}</p>
      <label class="fl-duties">Duties (one per line) <textarea class="field-input" rows="2" data-fll="duties">${e(x.duties.join("\n"))}</textarea></label>
      <h4>Rent</h4>
      <ul class="fl-list">${x.rents.map(r => `<li class="${A.overdue.includes(r.id) ? "fl-flagged" : ""}"><span><strong>${e(r.dueOn)}</strong> · ${e(L.money(r.amount))}${r.paidOn ? ` · paid ${e(L.money(r.paid))} on ${e(r.paidOn)}` : ""}</span>${r.paidOn ? `<button type="button" class="btn btn-sm" data-fl-receipt="${e(r.id)}">Receipt</button>` : `<button type="button" class="btn btn-sm" data-fl-pay="${e(r.id)}">Mark paid</button>`}<button type="button" class="btn btn-sm" data-fl-del="${e(r.id)}" aria-label="Remove rent ${e(r.id)}">Remove</button></li>`).join("") || `<li class="fl-empty">None yet.</li>`}</ul>
      <div class="fl-add"><input type="date" class="field-input" id="flRentDue" aria-label="Rent due on"><input class="field-input" id="flRentAmt" inputmode="decimal" placeholder="Amount ($, blank for a year's rent)" aria-label="Rent amount"><button type="button" class="btn btn-sm" data-fl-act="rent">Add rent due</button></div>
      <div class="fl-actions"><button type="button" class="btn btn-primary" data-fl-doc="end">Draft: notice to end</button><button type="button" class="btn" data-fl-doc="change">Draft: notice to change terms</button><button type="button" class="btn btn-sm" data-fl-del="${e(x.id)}">Remove lease</button></div>
    </div>`;
  }
  wrap.innerHTML = `
    <ul class="fl-list">${t.leases.map(l => `<li class="${l.id === pick ? "fl-picked" : ""}${l.rents.some(r => A.overdue.includes(r.id)) ? " fl-flagged" : ""}"><button type="button" class="btn-link" data-fl-pick="${e(l.id)}">${e(l.other)}</button><span>${e(L.KINDS[l.kind])}${A.noticeBy[l.id] ? ` · notice by ${e(A.noticeBy[l.id])}` : ""}</span></li>`).join("") || `<li class="fl-empty">No leases yet.</li>`}</ul>
    <div class="fl-add"><input class="field-input" id="flOther" placeholder="Landlord or tenant name" aria-label="Other side"><select class="field-input" id="flRole" aria-label="My role">${opts(L.ROLES, "tenant")}</select><button type="button" class="btn btn-sm" data-fl-act="lease">Add lease</button></div>
    ${editor}
    <div class="fl-docs"><span>${docs.length ? `<strong>Documents: ${docs.map(d => e(d.id)).join(", ")}</strong>` : "Add the lease, rent checks and letters."}</span><label class="btn btn-sm">Add documents<input type="file" multiple hidden class="fl-files" aria-label="Lease documents"></label></div>
    <div class="fl-warn">${L.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openFarmLeases = async function openFarmLeases() {
  const L = FarmLeases, wrap = document.createElement("div");
  wrap.className = "farm-leases";
  let pick = L.read(caseData).leases[0]?.id || "";
  const draw = () => renderFarmLeases(wrap, pick);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return false; } saveCaseState(); draw(); return true; };
  draw();
  wrap.addEventListener("change", async ev => {
    const x = ev.target;
    if (x.matches(".fl-files")) { const n = await addFarmLeaseDocs(x.files); notify(`Added ${n} file${n === 1 ? "" : "s"}.`, "info"); draw(); return; }
    if (x.dataset.flField) { const l = L.read(caseData).leases.find(y => y.id === pick); done(L.updateLease(caseData, pick, { fieldIds: x.checked ? [...l.fieldIds, x.dataset.flField] : l.fieldIds.filter(f => f !== x.dataset.flField) })); }
    else if ("fllWritten" in x.dataset) done(L.updateLease(caseData, pick, { written: x.checked }));
    else if (x.dataset.fll) done(L.updateLease(caseData, pick, { [x.dataset.fll]: x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    const v = id => wrap.querySelector(`#${id}`).value;
    if (b.dataset.flAct === "lease") { const r = L.addLease(caseData, { other: v("flOther"), role: v("flRole") }); if (r.lease) pick = r.lease.id; done(r); }
    else if (b.dataset.flAct === "rent") done(L.addRent(caseData, pick, { dueOn: v("flRentDue"), amount: v("flRentAmt") }));
    else if (b.dataset.flPay) done(L.payRent(caseData, b.dataset.flPay, {}));
    else if (b.dataset.flPick) { pick = b.dataset.flPick; draw(); }
    else if (b.dataset.flDel) { if (done(L.remove(caseData, b.dataset.flDel)) && b.dataset.flDel === pick) { pick = L.read(caseData).leases[0]?.id || ""; draw(); } }
    else if (b.dataset.flReceipt || b.dataset.flDoc) { const r = b.dataset.flReceipt ? draftFarmLeaseDoc(pick, "receipt", { rent: b.dataset.flReceipt }) : draftFarmLeaseDoc(pick, b.dataset.flDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
  });
  await openDialog({ title: "Farmland leases", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
