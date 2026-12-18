// Function Module: Toll bills and violation fees (#1008). The car, each notice with why it can be disputed, documents
// (exhibits) and drafts. Logic in toll-bills.js.
window.tolEsc = function tolEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts a dispute to the agency ("dispute"), a request to pay the tolls and waive the fees ("waive") or a dispute to the rental company ("rental") */
window.draftTollBillsDoc = function draftTollBillsDoc(which = "dispute") {
  const T = TollBills, t = T.read(caseData), name = getDocumentContext?.().activeParty?.name || "", plate = t.plate || "car";
  const [title, html] = which === "dispute" ? [`Toll notice dispute: ${plate}`, T.disputeHtml(caseData, { name })]
    : which === "waive" ? [`Toll fee waiver request: ${plate}`, T.waiveHtml(caseData, { name })]
    : which === "rental" ? [`Rental toll charge dispute: ${t.rental || plate}`, T.rentalHtml(caseData, { name })] : [];
  if (!title) return { error: "Document is dispute, waive or rental." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

/** Files notices, transponder statements, the bill of sale or rental receipt as exhibits tagged toll-bills */
window.addTollBillsDocs = async function addTollBillsDocs(files) {
  const T = TollBills;
  if (!files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  const plate = T.read(caseData).plate;
  for (const ex of added) { CaseDocs.addTag(caseData, ex, T.TAG); ex.tollBills = { plate, at: new Date().toISOString() }; }
  T.attachDocs(caseData, added.map(e => journalExhibitUid(e)));
  saveCaseState();
  renderAll();
  return added.length;
};

window.renderTollBills = function renderTollBills(wrap) {
  const T = TollBills, e = tolEsc, t = T.read(caseData), A = T.analysis(caseData);
  const txt = (k, l, ph = "") => `<label>${l} <input class="field-input" data-tol="${k}" value="${e(t[k])}"${ph ? ` placeholder="${e(ph)}"` : ""}></label>`;
  const d = (k, l) => `<label>${l} <input type="date" class="field-input" data-tol="${k}" value="${e(t[k])}"></label>`;
  const opts = (map, cur) => Object.entries(map).map(([v, x]) => `<option value="${v}"${v === cur ? " selected" : ""}>${e(x)}</option>`).join("");
  wrap.innerHTML = `
    <h4 class="tol-first">The car</h4>
    <div class="tol-grid">${txt("plate", "Plate")}${txt("state", "Plate state")}${txt("transponder", "Transponder account")}${txt("rental", "Rental company", "If it was a rental")}
      <label>Left your hands <select class="field-input" data-tol="goneWhy"><option value="">Still mine</option>${opts(T.GONE, t.goneWhy)}</select></label>${d("goneOn", "On")}${d("movedOn", "Moved on")}</div>
    ${t.notices.length ? `<p class="tol-total">Open: tolls <strong>${e(T.money(A.tolls))}</strong>, fees <strong>${e(T.money(A.fees))}</strong>${A.disputable ? `; you can dispute about <strong>${e(T.money(A.disputable))}</strong>` : ""}</p>` : ""}
    <h4>Notices</h4>
    <ul class="tol-list">${t.notices.map(x => { const r = A.rows.find(y => y.id === x.id); return `<li><div class="tol-row"><span><strong>${e(x.id)}</strong> ${x.number ? `#${e(x.number)} ` : ""}${e(x.agency)} ${e(x.travelOn)}${x.plaza ? ` at ${e(x.plaza)}` : ""}: toll ${e(T.money(x.toll))}, fees ${e(T.money(x.fees))}${x.dueOn ? `, due ${e(x.dueOn)}` : ""}${r.overdue ? ` <em class="tol-near">past due</em>` : r.soon ? ` <em class="tol-near">due soon</em>` : ""}${r.reasons.length ? `<br><span class="tol-why">${r.reasons.map(y => e(y.text)).join("; ")}</span>` : ""}</span><button type="button" class="btn btn-sm" data-tol-del="${e(x.id)}" aria-label="Remove ${e(x.id)}">Remove</button></div>
      <div class="tol-state"><label>Status <select class="field-input" data-tol-id="${e(x.id)}" data-tol-field="status">${opts(T.STATUS, x.status)}</select></label><label>Transponder <select class="field-input" data-tol-id="${e(x.id)}" data-tol-field="tag">${opts(T.TAG_PAID, x.tag)}</select></label></div></li>`; }).join("") || `<li class="tol-empty">None yet.</li>`}</ul>
    <div class="tol-add"><input class="field-input" id="tolAgency" placeholder="Agency" aria-label="Agency"><input class="field-input" id="tolNumber" placeholder="Notice number" aria-label="Notice number"><input class="field-input" id="tolPlaza" placeholder="Plaza or road" aria-label="Plaza or road">
      <label class="tol-mini">Travel date<input type="date" class="field-input" id="tolTravel"></label><label class="tol-mini">Due date<input type="date" class="field-input" id="tolDue"></label>
      <input class="field-input tol-short" id="tolToll" inputmode="decimal" placeholder="Toll $" aria-label="Toll"><input class="field-input tol-short" id="tolFees" inputmode="decimal" placeholder="Fees $" aria-label="Fees">
      <select class="field-input tol-short" id="tolTag" aria-label="Transponder paid it">${opts(T.TAG_PAID, "unsure")}</select><button type="button" class="btn btn-sm" data-tol-act="notice">Add</button></div>
    <div class="tol-docs"><span>${t.docs.length ? `<strong>Documents: ${t.docs.map(u => e(journalExhibitLabel?.(u) || "(removed)")).join(", ")}</strong>` : "Add the notices, transponder statements and the bill of sale, rental receipt or police report."}</span>
      <label class="btn btn-sm">Add documents<input type="file" multiple hidden class="tol-files" aria-label="Toll documents"></label></div>
    <div class="tol-actions"><button type="button" class="btn btn-primary" data-tol-doc="dispute">Draft: dispute</button><button type="button" class="btn" data-tol-doc="waive">Draft: pay toll, waive fees</button>${t.rental ? `<button type="button" class="btn" data-tol-doc="rental">Draft: rental company dispute</button>` : ""}</div>
    <div class="tol-links"><button type="button" class="btn-link" data-tol-open="rental">Rental car</button><button type="button" class="btn-link" data-tol-open="ticket">Traffic ticket</button><button type="button" class="btn-link" data-tol-open="deadlines">Deadlines</button></div>
    <div class="tol-warn">${T.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openTollBills = async function openTollBills() {
  const T = TollBills, wrap = document.createElement("div");
  wrap.className = "toll-bills";
  const draw = () => renderTollBills(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  const v = id => wrap.querySelector(`#${id}`).value;
  draw();
  wrap.addEventListener("change", async ev => {
    const x = ev.target;
    if (x.matches(".tol-files")) { const n = await addTollBillsDocs(x.files); notify(`Added ${n} file${n === 1 ? "" : "s"}.`, "info"); draw(); return; }
    if (x.dataset.tolId) done(T.updateNotice(caseData, x.dataset.tolId, { [x.dataset.tolField]: x.value }));
    else if (x.dataset.tol) done(T.set(caseData, { [x.dataset.tol]: x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.tolAct === "notice") done(T.addNotice(caseData, { agency: v("tolAgency"), number: v("tolNumber"), plaza: v("tolPlaza"), travelOn: v("tolTravel"), dueOn: v("tolDue"), toll: v("tolToll"), fees: v("tolFees"), tag: v("tolTag") }));
    else if (b.dataset.tolDel) done(T.removeNotice(caseData, b.dataset.tolDel));
    else if (b.dataset.tolDoc) { const r = draftTollBillsDoc(b.dataset.tolDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.tolOpen) { wrap.closest("dialog")?.close(); ({ rental: () => openRentalCar?.(), ticket: () => openTrafficTicket?.(), deadlines: () => openDeadlines?.() })[b.dataset.tolOpen]?.(); }
  });
  await openDialog({ title: "Toll bills and violation fees", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
