// Function Module: Mobile home park (#999). Lot lease, notices, utility bills, park problems, documents (exhibits) and
// drafts. Logic in mobile-home-park.js.
window.mhpEsc = function mhpEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts an objection to a notice ("objection"), a repair demand ("repair"), a records request ("records") or a state complaint ("agency") */
window.draftMobileHomeParkDoc = function draftMobileHomeParkDoc(which = "objection", opts = {}) {
  const M = MobileHomePark, t = M.read(caseData), name = getDocumentContext?.().activeParty?.name || "", park = t.park || "the park";
  const [title, html] = which === "objection" ? [`Objection to ${park}'s notice`, M.objectionHtml(caseData, { name, notice: opts.notice })]
    : which === "repair" ? [`Repair demand: ${park}`, M.repairHtml(caseData, { name })]
    : which === "records" ? [`Records request: ${park}`, M.recordsHtml(caseData, { name })]
    : which === "agency" ? [`Complaint about ${park}`, M.agencyHtml(caseData, { name })] : [];
  if (!title) return { error: "Document is objection, repair, records or agency." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

/** Files the lot lease, park rules, notices, utility bills and photos as exhibits tagged mobile-home-park */
window.addMobileHomeParkDocs = async function addMobileHomeParkDocs(files) {
  const M = MobileHomePark;
  if (!files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  const park = M.read(caseData).park;
  for (const ex of added) { CaseDocs.addTag(caseData, ex, M.TAG); ex.mobileHomePark = { park, at: new Date().toISOString() }; }
  M.attachDocs(caseData, added.map(e => journalExhibitUid(e)));
  saveCaseState();
  renderAll();
  return added.length;
};

window.renderMobileHomePark = function renderMobileHomePark(wrap) {
  const M = MobileHomePark, e = mhpEsc, t = M.read(caseData), A = M.analysis(caseData);
  const txt = (k, l, ph = "") => `<label>${l} <input class="field-input" data-mhp="${k}" value="${e(t[k])}"${ph ? ` placeholder="${e(ph)}"` : ""}></label>`;
  const sel = (k, l, map) => `<label>${l} <select class="field-input" data-mhp="${k}">${Object.entries(map).map(([v, x]) => `<option value="${v}"${v === t[k] ? " selected" : ""}>${e(x)}</option>`).join("")}</select></label>`;
  const del = id => `<button type="button" class="btn btn-sm" data-mhp-del="${e(id)}" aria-label="Remove ${e(id)}">Remove</button>`;
  const flag = s => ` <em class="mhp-near">${e(s)}</em>`;
  wrap.innerHTML = `
    <h4 class="mhp-first">The park and your lot</h4>
    <div class="mhp-grid">${txt("park", "Park name")}${txt("lot", "Lot or space")}${txt("manager", "Manager")}${txt("owner", "Park owner")}${txt("state", "State", "Florida")}${sel("leaseKind", "Lot lease", M.LEASES)}
      ${t.leaseKind === "fixed" ? `<label>Lease ends <input type="date" class="field-input" data-mhp="leaseEnds" value="${e(t.leaseEnds)}"></label>` : ""}
      <label>Lot rent ($/month) <input class="field-input" inputmode="decimal" data-mhp="rent" value="${t.rent ? (t.rent / 100).toFixed(2) : ""}"></label>
      <label>Notice required (days) <input class="field-input" inputmode="numeric" data-mhp="noticeDays" value="${t.noticeDays || ""}" placeholder="90"></label></div>
    <h4>Notices from the park</h4>
    <ul class="mhp-list">${t.notices.map(x => `<li><span><strong>${e(x.id)}</strong> ${e(M.NOTICES[x.kind])}, received ${e(x.receivedOn)}${x.effectiveOn ? `, effective ${e(x.effectiveOn)}` : ""}${x.amount ? `, ${e(M.money(x.amount))}` : ""}${x.what ? `: ${e(x.what)}` : ""}${A.short.includes(x.id) ? flag("short notice") : ""}</span>${del(x.id)}</li>`).join("") || `<li class="mhp-empty">None yet.</li>`}</ul>
    <div class="mhp-add"><select class="field-input" id="mhpKind" aria-label="Notice kind">${Object.entries(M.NOTICES).map(([v, x]) => `<option value="${v}">${e(x)}</option>`).join("")}</select>
      <label class="mhp-mini">Received <input type="date" class="field-input" id="mhpReceived"></label><label class="mhp-mini">Effective <input type="date" class="field-input" id="mhpEffective"></label>
      <input class="field-input mhp-amt" id="mhpAmount" inputmode="decimal" placeholder="New rent $" aria-label="New amount"><input class="field-input" id="mhpWhat" placeholder="What it says" aria-label="What the notice says"><button type="button" class="btn btn-sm" data-mhp-act="notice">Add</button></div>
    <h4>Utility bills from the park</h4>
    <ul class="mhp-list">${t.bills.map(x => `<li><span><strong>${e(x.month)}</strong> charged ${e(M.money(x.charged))}${x.basis ? `, basis ${e(M.money(x.basis))}` : ""}${A.over.includes(x.id) ? flag(`${M.money(x.charged - x.basis)} over`) : ""}</span>${del(x.id)}</li>`).join("") || `<li class="mhp-empty">None yet.</li>`}</ul>
    <div class="mhp-add"><input type="month" class="field-input mhp-month" id="mhpMonth" aria-label="Bill month"><input class="field-input mhp-amt" id="mhpCharged" inputmode="decimal" placeholder="Charged $" aria-label="Charged"><input class="field-input mhp-amt" id="mhpBasis" inputmode="decimal" placeholder="Actual cost $" aria-label="Actual cost"><button type="button" class="btn btn-sm" data-mhp-act="bill">Add</button></div>
    <h4>Park problems</h4>
    <ul class="mhp-list">${t.problems.map(x => `<li><span><strong>${e(x.id)}</strong> ${e(x.what)}${x.reportedOn ? `, reported ${e(x.reportedOn)}` : ""}${x.fixedOn ? `, fixed ${e(x.fixedOn)}` : A.longOpen.includes(x.id) ? flag("over 30 days") : ""}</span><span class="mhp-row-actions">${x.fixedOn ? "" : `<button type="button" class="btn btn-sm" data-mhp-fixed="${e(x.id)}">Fixed today</button>`}${del(x.id)}</span></li>`).join("") || `<li class="mhp-empty">None yet.</li>`}</ul>
    <div class="mhp-add"><input class="field-input" id="mhpProblem" placeholder="Sewer backs up near lot 14" aria-label="Problem"><label class="mhp-mini">Reported <input type="date" class="field-input" id="mhpReported"></label><button type="button" class="btn btn-sm" data-mhp-act="problem">Add</button></div>
    <div class="mhp-docs"><span>${t.docs.length ? `<strong>Documents: ${t.docs.map(u => e(journalExhibitLabel?.(u) || "(removed)")).join(", ")}</strong>` : "Add the lot lease, park rules, each notice, utility bills, rent receipts and photos."}</span>
      <label class="btn btn-sm">Add documents<input type="file" multiple hidden class="mhp-files" aria-label="Mobile home park documents"></label></div>
    <div class="mhp-actions"><button type="button" class="btn btn-primary" data-mhp-doc="objection">Draft: object to a notice</button><button type="button" class="btn" data-mhp-doc="repair">Draft: repair demand</button><button type="button" class="btn" data-mhp-doc="records">Draft: records request</button><button type="button" class="btn" data-mhp-doc="agency">Draft: state complaint</button></div>
    <div class="mhp-links"><button type="button" class="btn-link" data-mhp-open="eviction">Being evicted</button><button type="button" class="btn-link" data-mhp-open="rent">Rent increase notice</button><button type="button" class="btn-link" data-mhp-open="deadlines">Deadlines</button></div>
    <div class="mhp-warn">${M.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openMobileHomePark = async function openMobileHomePark() {
  const M = MobileHomePark, wrap = document.createElement("div");
  wrap.className = "mobile-home-park";
  const draw = () => renderMobileHomePark(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  const v = id => wrap.querySelector(`#${id}`).value;
  draw();
  wrap.addEventListener("change", async ev => {
    const x = ev.target;
    if (x.matches(".mhp-files")) { const n = await addMobileHomeParkDocs(x.files); notify(`Added ${n} file${n === 1 ? "" : "s"}.`, "info"); draw(); return; }
    if (x.dataset.mhp) done(M.set(caseData, { [x.dataset.mhp]: x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    const act = b.dataset.mhpAct;
    if (act === "notice") done(M.addNotice(caseData, { kind: v("mhpKind"), receivedOn: v("mhpReceived"), effectiveOn: v("mhpEffective"), amount: v("mhpAmount"), what: v("mhpWhat") }));
    else if (act === "bill") done(M.addBill(caseData, { month: v("mhpMonth"), charged: v("mhpCharged"), basis: v("mhpBasis") }));
    else if (act === "problem") done(M.addProblem(caseData, { what: v("mhpProblem"), reportedOn: v("mhpReported") }));
    else if (b.dataset.mhpFixed) done(M.updateProblem(caseData, b.dataset.mhpFixed, { fixedOn: new Date().toISOString().slice(0, 10) }));
    else if (b.dataset.mhpDel) done(M.remove(caseData, b.dataset.mhpDel));
    else if (b.dataset.mhpDoc) { const r = draftMobileHomeParkDoc(b.dataset.mhpDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.mhpOpen) { wrap.closest("dialog")?.close(); ({ eviction: () => openEviction?.(), rent: () => openRentIncrease?.(), deadlines: () => openDeadlines?.() })[b.dataset.mhpOpen]?.(); }
  });
  await openDialog({ title: "Mobile home park", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
