// Function Module: Event tickets cancelled or postponed (#1061). The event and order, what changed, the refund
// policy and window, requests, the card dispute, documents (exhibits) and drafts. Logic in event-refund.js.
window.evtEsc = function evtEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts a refund request ("refund"), a card dispute letter ("dispute") or an attorney general complaint ("complaint") */
window.draftEventRefundDoc = function draftEventRefundDoc(which = "refund") {
  const E = EventRefund, t = E.read(caseData), name = getDocumentContext?.().activeParty?.name || "", what = t.event || "event tickets";
  const label = u => journalExhibitLabel?.(u) || "(removed)";
  const [title, html] = which === "refund" ? [`Ticket refund request: ${what}`, E.refundHtml(caseData, { name })]
    : which === "dispute" ? [`Card dispute: ${what}`, E.disputeHtml(caseData, { name, label })]
    : which === "complaint" ? [`Attorney general complaint: ${t.seller || what}`, E.complaintHtml(caseData)] : [];
  if (!title) return { error: "Document is refund, dispute or complaint." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

/** Files the order email, the change notice, the policy and answers as exhibits tagged event-refund */
window.addEventRefundDocs = async function addEventRefundDocs(files) {
  const E = EventRefund;
  if (!files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  for (const ex of added) { CaseDocs.addTag(caseData, ex, E.TAG); ex.eventRefund = { event: E.read(caseData).event, at: new Date().toISOString() }; }
  E.attachDocs(caseData, added.map(e => journalExhibitUid(e)));
  saveCaseState();
  renderAll();
  return added.length;
};

window.renderEventRefund = function renderEventRefund(wrap) {
  const E = EventRefund, e = evtEsc, t = E.read(caseData), A = E.analysis(caseData);
  const $ = c => (c ? (c / 100).toFixed(2) : "");
  const txt = (k, l, ph = "") => `<label>${l} <input class="field-input" data-evt="${k}" value="${e(t[k])}"${ph ? ` placeholder="${e(ph)}"` : ""}></label>`;
  const wide = (k, l, ph = "") => `<label class="evt-wide">${l} <textarea class="field-input" rows="2" data-evt="${k}"${ph ? ` placeholder="${e(ph)}"` : ""}>${e(t[k])}</textarea></label>`;
  const amt = (k, l) => `<label>${l} <input class="field-input" inputmode="decimal" data-evt="${k}" value="${$(t[k])}"></label>`;
  const d = (k, l) => `<label>${l} <input type="date" class="field-input" data-evt="${k}" value="${e(t[k])}"></label>`;
  const sel = (k, l, map) => `<label>${l} <select class="field-input" data-evt="${k}">${Object.entries(map).map(([v, x]) => `<option value="${v}"${v === t[k] ? " selected" : ""}>${e(x)}</option>`).join("")}</select></label>`;
  wrap.innerHTML = `
    <h4 class="evt-first">The event and order</h4>
    <div class="evt-grid">${txt("event", "Event", "Big Show tour")}${txt("venue", "Venue")}${d("eventOn", "Event date")}${txt("seller", "Bought from", "Ticketmaster")}${sel("sellerKind", "Kind of seller", E.SELLERS)}${txt("orderNumber", "Order number")}
      ${amt("price", "Ticket price ($)")}${amt("fees", "Fees ($)")}${sel("paidBy", "Paid with", E.PAID)}</div>
    ${A.paid ? `<p class="evt-total">Paid <strong>${e(E.money(A.paid))}</strong>${A.owed !== A.paid ? `; still owed <strong>${e(E.money(A.owed))}</strong>` : ""}.</p>` : ""}
    <h4>What changed</h4>
    <div class="evt-grid">${sel("change", "What happened", E.CHANGES)}${d("changedOn", "Announced on")}${t.change === "postponed" || t.change === "moved" ? d("newDate", "New date") : ""}${d("windowEnds", "Refund window ends")}
      ${wide("policy", "What the refund policy says", "Refunds available for 30 days after a postponement is announced.")}</div>
    <h4>Asking for the refund</h4>
    <ul class="evt-list">${t.requests.map(x => `<li><span>${x.on ? `<strong>${e(x.on)}</strong> · ` : ""}${e(E.HOW[x.how])}: ${e(x.said)}</span><button type="button" class="btn btn-sm" data-evt-del="${e(x.id)}" aria-label="Remove ${e(x.id)}">Remove</button></li>`).join("") || `<li class="evt-empty">No requests yet.</li>`}</ul>
    <div class="evt-add"><input type="date" class="field-input" id="evtOn" aria-label="Request date"><select class="field-input" id="evtHow" aria-label="Asked by">${Object.entries(E.HOW).map(([v, x]) => `<option value="${v}">${e(x)}</option>`).join("")}</select><input class="field-input" id="evtSaid" placeholder="Asked for a refund; they offered a credit" aria-label="What was said"><button type="button" class="btn btn-sm" data-evt-act="request">Add</button></div>
    <div class="evt-grid">${sel("offered", "What they offered", E.OFFERED)}${amt("refunded", "Refunded so far ($)")}${d("refundOn", "Refunded on")}</div>
    ${t.paidBy === "credit" || t.paidBy === "debit" ? `<h4>Card dispute</h4><div class="evt-grid">${d("statementOn", "Statement showing the charge")}${d("disputeOn", "Dispute sent on")}${A.disputeBy ? `<p class="evt-note">Billing dispute due by <strong>${e(A.disputeBy)}</strong></p>` : ""}</div>` : ""}
    <div class="evt-docs"><span>${t.docs.length ? `<strong>Documents: ${t.docs.map(u => e(journalExhibitLabel?.(u) || "(removed)")).join(", ")}</strong>` : "Add the order email, the cancellation or postponement notice, the policy and their answers."}</span>
      <label class="btn btn-sm">Add documents<input type="file" multiple hidden class="evt-files" aria-label="Ticket refund documents"></label></div>
    <div class="evt-actions"><button type="button" class="btn btn-primary" data-evt-doc="refund">Draft: refund request</button><button type="button" class="btn" data-evt-doc="dispute">Draft: card dispute</button><button type="button" class="btn" data-evt-doc="complaint">Draft: attorney general complaint</button></div>
    <div class="evt-links"><button type="button" class="btn-link" data-evt-open="small">Small claims</button><button type="button" class="btn-link" data-evt-open="deadlines">Deadlines</button></div>
    <div class="evt-warn">${E.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openEventRefund = async function openEventRefund() {
  const E = EventRefund, wrap = document.createElement("div");
  wrap.className = "event-refund";
  const draw = () => renderEventRefund(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  draw();
  wrap.addEventListener("change", async ev => {
    const x = ev.target;
    if (x.matches(".evt-files")) { const n = await addEventRefundDocs(x.files); notify(`Added ${n} file${n === 1 ? "" : "s"}.`, "info"); draw(); return; }
    if (x.dataset.evt) done(E.set(caseData, { [x.dataset.evt]: x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.evtAct === "request") done(E.addRequest(caseData, { on: wrap.querySelector("#evtOn").value, how: wrap.querySelector("#evtHow").value, said: wrap.querySelector("#evtSaid").value }));
    else if (b.dataset.evtDel) done(E.removeRequest(caseData, b.dataset.evtDel));
    else if (b.dataset.evtDoc) { const r = draftEventRefundDoc(b.dataset.evtDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.evtOpen) { wrap.closest("dialog")?.close(); ({ small: () => openSmallClaims?.(), deadlines: () => openDeadlines?.() })[b.dataset.evtOpen]?.(); }
  });
  await openDialog({ title: "Event tickets: cancelled or postponed", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
