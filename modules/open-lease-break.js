// Function Module: Breaking a lease early (#961). The lease, the reason and proof (exhibits), notice and move-out
// dates, rent at stake and drafts. Logic in lease-break.js.
window.lbkEsc = function lbkEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the notice ("notice"), a move-out inspection request ("inspection") or the re-renting letter ("rerent") */
window.draftLeaseBreakDoc = function draftLeaseBreakDoc(which = "notice") {
  const L = LeaseBreak, t = L.read(caseData), name = getDocumentContext?.().activeParty?.name || "", where = t.address || "lease";
  const label = u => journalExhibitLabel?.(u) || "(removed)";
  const [title, html] = which === "notice" ? [`Notice of early lease termination: ${where}`, L.noticeHtml(caseData, { name, label })]
    : which === "inspection" ? [`Move-out inspection request: ${where}`, L.inspectionHtml(caseData, { name })]
    : which === "rerent" ? [`Re-renting the unit: ${where}`, L.rerentHtml(caseData, { name })] : [];
  if (!title) return { error: "Document is notice, inspection or rerent." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

/** Files proof (orders, a protective order, a doctor's letter, repair requests) as exhibits tagged lease-break */
window.addLeaseBreakProof = async function addLeaseBreakProof(files) {
  const L = LeaseBreak;
  if (!files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  const reason = L.read(caseData).reason;
  for (const ex of added) { CaseDocs.addTag(caseData, ex, L.TAG); ex.leaseBreak = { reason, at: new Date().toISOString() }; }
  L.attachProof(caseData, added.map(e => journalExhibitUid(e)));
  saveCaseState();
  renderAll();
  return added.length;
};

window.renderLeaseBreak = function renderLeaseBreak(wrap) {
  const L = LeaseBreak, e = lbkEsc, t = L.read(caseData), A = L.analysis(caseData), R = L.REASONS[t.reason];
  const $ = c => (c ? (c / 100).toFixed(2) : "");
  const txt = (k, l, ph = "") => `<label>${l} <input class="field-input" data-lbk="${k}" value="${e(t[k])}"${ph ? ` placeholder="${e(ph)}"` : ""}></label>`;
  const amt = (k, l) => `<label>${l} <input class="field-input" inputmode="decimal" data-lbk="${k}" value="${$(t[k])}"></label>`;
  const d = (k, l) => `<label>${l} <input type="date" class="field-input" data-lbk="${k}" value="${e(t[k])}"></label>`;
  const num = (k, l, v) => `<label>${l} <input class="field-input" inputmode="numeric" data-lbk="${k}" value="${v}"></label>`;
  wrap.innerHTML = `
    <h4 class="lbk-first">The lease</h4>
    <div class="lbk-grid">${txt("landlord", "Landlord or manager")}<label class="lbk-wide">Address <input class="field-input" data-lbk="address" value="${e(t.address)}"></label>${txt("state", "State", "WA")}
      ${d("leaseEnd", "Lease ends")}${amt("rent", "Monthly rent ($)")}${num("rentDueDay", "Rent due on day", t.rentDueDay)}${amt("deposit", "Deposit ($)")}
      <label class="lbk-wide">Early termination clause <input class="field-input" data-lbk="earlyClause" value="${e(t.earlyClause)}" placeholder="Section 14: 60 days' notice and one month's rent"></label>${amt("earlyFee", "Early termination fee ($)")}${num("noticeDays", "Days' notice required", t.noticeDays || "")}</div>
    <h4>Why you need to leave</h4>
    <div class="lbk-reasons" role="radiogroup" aria-label="Reason">${Object.entries(L.REASONS).map(([k, r]) => `<label class="lbk-reason${k === t.reason ? " lbk-on" : ""}"><input type="radio" name="lbk-reason" data-lbk="reason" value="${k}"${k === t.reason ? " checked" : ""}> ${e(r.label)}</label>`).join("")}</div>
    ${R && R.plain ? `<p class="lbk-plain">${e(R.plain)}</p>` : ""}
    <div class="lbk-proof"><span>${R && R.proof ? `Proof: ${e(R.proof)}.` : "Proof"} ${t.proof.length ? `<strong>Added: ${t.proof.map(u => e(journalExhibitLabel?.(u) || "(removed)")).join(", ")}</strong>` : "None added yet."}</span>
      <label class="btn btn-sm">Add proof<input type="file" multiple hidden class="lbk-files" aria-label="Proof for leaving early"></label></div>
    <h4>Dates</h4>
    <div class="lbk-grid">${d("moveOutOn", "Moving out on")}${d("noticeSentOn", "Notice sent on")}${d("rerentAskedOn", "Asked about re-renting")}${d("rerentedOn", "Re-rented on")}${amt("newRent", "New tenant's rent ($)")}${amt("landlordClaim", "Landlord says I owe ($)")}</div>
    <div class="lbk-info">
      ${A.noticeBy ? `<p>Notice due by <strong>${e(A.noticeBy)}</strong>${t.noticeSentOn ? ` · sent ${e(t.noticeSentOn)}` : ""}</p>` : ""}
      ${A.scraEnd ? `<p>Lease ends under the SCRA on <strong>${e(A.scraEnd)}</strong></p>` : ""}
      ${A.remaining ? `<p>Rent left after ${e(A.from)}: <strong>${e(L.money(A.remaining))}</strong>${t.earlyFee ? ` · early fee ${e(L.money(t.earlyFee))}` : ""}${t.rerentedOn ? ` · with re-renting: <strong>${e(L.money(A.withRerent))}</strong>` : ""}</p>` : "<p>Add the move-out date, lease end and rent to see the rent at stake.</p>"}
    </div>
    <div class="lbk-actions"><button type="button" class="btn btn-primary" data-lbk-doc="notice">Draft: notice to end the lease</button><button type="button" class="btn" data-lbk-doc="inspection">Draft: move-out inspection request</button><button type="button" class="btn" data-lbk-doc="rerent">Draft: ask about re-renting</button></div>
    <div class="lbk-links"><button type="button" class="btn-link" data-lbk-open="deposit">Security deposit</button><button type="button" class="btn-link" data-lbk-open="scra">Servicemember protections</button><button type="button" class="btn-link" data-lbk-open="repairs">Repairs and habitability</button><button type="button" class="btn-link" data-lbk-open="deadlines">Deadlines</button></div>
    <div class="lbk-warn">${L.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openLeaseBreak = async function openLeaseBreak() {
  const L = LeaseBreak, wrap = document.createElement("div");
  wrap.className = "lease-break";
  const draw = () => renderLeaseBreak(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  draw();
  wrap.addEventListener("change", async ev => {
    const x = ev.target;
    if (x.matches(".lbk-files")) { const n = await addLeaseBreakProof(x.files); notify(`Added ${n} file${n === 1 ? "" : "s"} as proof.`, "info"); draw(); return; }
    if (x.dataset.lbk) done(L.set(caseData, { [x.dataset.lbk]: x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.lbkDoc) { const r = draftLeaseBreakDoc(b.dataset.lbkDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.lbkOpen) { wrap.closest("dialog")?.close(); ({ deposit: () => openSecurityDeposit?.(), scra: () => openScra?.(), repairs: () => openTenantRepairs?.(), deadlines: () => openDeadlines?.() })[b.dataset.lbkOpen]?.(); }
  });
  await openDialog({ title: "Breaking a lease early", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
