// Function Module: Buy now, pay later dispute (#1012). Each plan with its schedule and flags, documents (exhibits)
// and drafts. Logic in bnpl-dispute.js.
window.bnpEsc = function bnpEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts a lender dispute ("lender"), a merchant refund request ("merchant"), a CFPB complaint ("cfpb") or a card or bank dispute ("card") */
window.draftBnplDisputeDoc = function draftBnplDisputeDoc(which = "lender", id = "") {
  const B = BnplDispute, t = B.read(caseData), name = getDocumentContext?.().activeParty?.name || "";
  const plans = t.plans.filter(x => (id ? x.id === id : x.status === "open" && x.problem));
  const lender = [...new Set(plans.map(x => x.lender).filter(Boolean))].join(", ") || "lender", merchant = [...new Set(plans.map(x => x.merchant).filter(Boolean))].join(", ") || "merchant";
  const [title, html] = which === "lender" ? [`Pay-later dispute: ${lender}`, B.lenderHtml(caseData, { id, name })]
    : which === "merchant" ? [`Refund request: ${merchant}`, B.merchantHtml(caseData, { id, name })]
    : which === "cfpb" ? [`CFPB complaint: ${lender}`, B.cfpbHtml(caseData, { id, name })]
    : which === "card" ? [`Card or bank dispute: ${lender} installments`, B.cardHtml(caseData, { id, name })] : [];
  if (!title) return { error: "Document is lender, merchant, cfpb or card." };
  if (!plans.length) return { error: id ? `No plan ${id}.` : "Mark the problem on a plan first." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

/** Files the order, return receipt and tracking, plan statement and messages as exhibits tagged bnpl-dispute */
window.addBnplDisputeDocs = async function addBnplDisputeDocs(files) {
  const B = BnplDispute;
  if (!files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  const lender = B.read(caseData).plans[0]?.lender || "";
  for (const ex of added) { CaseDocs.addTag(caseData, ex, B.TAG); ex.bnplDispute = { lender, at: new Date().toISOString() }; }
  B.attachDocs(caseData, added.map(e => journalExhibitUid(e)));
  saveCaseState();
  renderAll();
  return added.length;
};

window.renderBnplDispute = function renderBnplDispute(wrap) {
  const B = BnplDispute, e = bnpEsc, t = B.read(caseData), A = B.analysis(caseData);
  const opts = (map, cur, blank = "") => `${blank ? `<option value="">${e(blank)}</option>` : ""}${Object.entries(map).map(([v, x]) => `<option value="${v}"${v === cur ? " selected" : ""}>${e(x)}</option>`).join("")}`;
  const f = (x, k, l, type = "text") => `<label class="bnp-mini">${l}<input${type === "date" ? ' type="date"' : ' inputmode="decimal"'} class="field-input" data-bnp-id="${e(x.id)}" data-bnp-field="${k}" value="${type === "money" ? (x[k] ? (x[k] / 100).toFixed(2) : "") : e(x[k])}"></label>`;
  wrap.innerHTML = `
    <div class="bnp-grid"><label>Installments paid with <select class="field-input" data-bnp="payWith">${opts(B.PAY_WITH, t.payWith, "Choose")}</select></label></div>
    ${A.disputed ? `<p class="bnp-total">In dispute: <strong>${e(B.money(A.disputed))}</strong> paid and late fees on open plans</p>` : ""}
    <h4 class="bnp-first">Plans</h4>
    <ul class="bnp-list">${t.plans.map(x => { const r = A.rows.find(y => y.id === x.id); return `<li><div class="bnp-row"><span><strong>${e(x.id)}</strong> ${e(x.lender)}${x.merchant ? ` for ${e(x.merchant)}` : ""}${x.order ? ` #${e(x.order)}` : ""}: ${e(B.money(x.amount))} in ${x.count} every ${x.every} days${x.firstOn ? ` from ${e(x.firstOn)}` : ""}${r.afterProblem.length ? ` <em class="bnp-near">${r.afterProblem.length} due after the problem</em>` : ""}${r.feesInDispute ? ` <em class="bnp-near">late fees during dispute</em>` : ""}${r.overdue ? ` <em class="bnp-near">no answer in 30 days</em>` : ""}${r.next ? `<br><span class="bnp-next">Next: ${e(r.next.on)}, ${e(B.money(r.next.amount))}</span>` : ""}</span><button type="button" class="btn btn-sm" data-bnp-del="${e(x.id)}" aria-label="Remove ${e(x.id)}">Remove</button></div>
      <div class="bnp-fields"><label class="bnp-mini">Problem<select class="field-input" data-bnp-id="${e(x.id)}" data-bnp-field="problem">${opts(B.PROBLEMS, x.problem, "None")}</select></label>${f(x, "problemOn", "Problem date", "date")}${f(x, "merchantOn", "Asked merchant", "date")}${f(x, "lenderOn", "Disputed with lender", "date")}${f(x, "paid", "Paid so far ($)", "money")}${f(x, "lateFees", "Late fees ($)", "money")}
        <label class="bnp-mini">Status<select class="field-input" data-bnp-id="${e(x.id)}" data-bnp-field="status">${opts(B.STATUS, x.status)}</select></label></div></li>`; }).join("") || `<li class="bnp-empty">None yet.</li>`}</ul>
    <div class="bnp-add"><input class="field-input" id="bnpLender" placeholder="Lender (Affirm, Klarna…)" aria-label="Lender"><input class="field-input" id="bnpMerchant" placeholder="Merchant" aria-label="Merchant"><input class="field-input bnp-short" id="bnpOrder" placeholder="Order #" aria-label="Order number">
      <input class="field-input bnp-short" id="bnpAmount" inputmode="decimal" placeholder="Amount $" aria-label="Purchase amount"><input class="field-input bnp-short" id="bnpCount" inputmode="numeric" placeholder="Payments (4)" aria-label="Number of payments"><input class="field-input bnp-short" id="bnpEvery" inputmode="numeric" placeholder="Every (14 days)" aria-label="Days between payments">
      <label class="bnp-mini">First payment<input type="date" class="field-input" id="bnpFirst"></label><button type="button" class="btn btn-sm" data-bnp-act="plan">Add</button></div>
    <div class="bnp-docs"><span>${t.docs.length ? `<strong>Documents: ${t.docs.map(u => e(journalExhibitLabel?.(u) || "(removed)")).join(", ")}</strong>` : "Add the order, return receipt and tracking, the plan statement and messages with the lender and merchant."}</span>
      <label class="btn btn-sm">Add documents<input type="file" multiple hidden class="bnp-files" aria-label="Pay-later documents"></label></div>
    <div class="bnp-actions"><button type="button" class="btn btn-primary" data-bnp-doc="lender">Draft: dispute to lender</button><button type="button" class="btn" data-bnp-doc="merchant">Draft: refund request to merchant</button><button type="button" class="btn${A.overdue.length ? " btn-primary" : ""}" data-bnp-doc="cfpb">Draft: CFPB complaint</button>${t.payWith ? `<button type="button" class="btn" data-bnp-doc="card">Draft: card or bank dispute</button>` : ""}</div>
    <div class="bnp-links"><button type="button" class="btn-link" data-bnp-open="purchase">Online purchase problem</button><button type="button" class="btn-link" data-bnp-open="billing">Billing dispute</button><button type="button" class="btn-link" data-bnp-open="deadlines">Deadlines</button></div>
    <div class="bnp-warn">${B.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openBnplDispute = async function openBnplDispute() {
  const B = BnplDispute, wrap = document.createElement("div");
  wrap.className = "bnpl-dispute";
  const draw = () => renderBnplDispute(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  const v = id => wrap.querySelector(`#${id}`).value;
  draw();
  wrap.addEventListener("change", async ev => {
    const x = ev.target;
    if (x.matches(".bnp-files")) { const n = await addBnplDisputeDocs(x.files); notify(`Added ${n} file${n === 1 ? "" : "s"}.`, "info"); draw(); return; }
    if (x.dataset.bnpId) done(B.updatePlan(caseData, x.dataset.bnpId, { [x.dataset.bnpField]: x.value }));
    else if (x.dataset.bnp) done(B.set(caseData, { [x.dataset.bnp]: x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.bnpAct === "plan") done(B.addPlan(caseData, { lender: v("bnpLender"), merchant: v("bnpMerchant"), order: v("bnpOrder"), amount: v("bnpAmount"), count: v("bnpCount"), every: v("bnpEvery"), firstOn: v("bnpFirst") }));
    else if (b.dataset.bnpDel) done(B.removePlan(caseData, b.dataset.bnpDel));
    else if (b.dataset.bnpDoc) { const r = draftBnplDisputeDoc(b.dataset.bnpDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.bnpOpen) { wrap.closest("dialog")?.close(); ({ purchase: () => openOnlinePurchase?.(), billing: () => openBillingDispute?.(), deadlines: () => openDeadlines?.() })[b.dataset.bnpOpen]?.(); }
  });
  await openDialog({ title: "Buy now, pay later dispute", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
