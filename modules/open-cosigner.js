// Function Module: Co-signed a loan or lease (#982). The account, its status, payments the co-signer made, requests,
// documents (exhibits) and drafts. Logic in cosigner.js.
window.csgEsc = function csgEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts a release request ("release"), a payment history request ("history") or a letter to the borrower ("borrower") */
window.draftCosignerDoc = function draftCosignerDoc(which = "release") {
  const C = Cosigner, t = C.read(caseData), name = getDocumentContext?.().activeParty?.name || "";
  const [title, html] = which === "release" ? [`Co-signer release request: ${t.lender || "lender"}`, C.releaseHtml(caseData, { name })]
    : which === "history" ? [`Payment history request: ${t.lender || "lender"}`, C.historyHtml(caseData, { name })]
    : which === "borrower" ? [`Letter to ${t.borrower || "the borrower"}`, C.borrowerHtml(caseData, { name })] : [];
  if (!title) return { error: "Document is release, history or borrower." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

/** Files the contract, statements, notices and proof of payments as exhibits tagged cosigner */
window.addCosignerDocs = async function addCosignerDocs(files) {
  const C = Cosigner;
  if (!files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  const lender = C.read(caseData).lender;
  for (const ex of added) { CaseDocs.addTag(caseData, ex, C.TAG); ex.cosigner = { lender, at: new Date().toISOString() }; }
  C.attachDocs(caseData, added.map(e => journalExhibitUid(e)));
  saveCaseState();
  renderAll();
  return added.length;
};

window.renderCosigner = function renderCosigner(wrap) {
  const C = Cosigner, e = csgEsc, t = C.read(caseData), A = C.analysis(caseData);
  const $ = c => (c ? (c / 100).toFixed(2) : "");
  const txt = (k, l, ph = "") => `<label>${l} <input class="field-input" data-csg="${k}" value="${e(t[k])}"${ph ? ` placeholder="${e(ph)}"` : ""}></label>`;
  const amt = (k, l) => `<label>${l} <input class="field-input" inputmode="decimal" data-csg="${k}" value="${$(t[k])}"></label>`;
  const num = (k, l) => `<label>${l} <input class="field-input" inputmode="numeric" data-csg="${k}" value="${t[k]}"></label>`;
  const d = (k, l) => `<label>${l} <input type="date" class="field-input" data-csg="${k}" value="${e(t[k])}"></label>`;
  const sel = (k, l, map) => `<label>${l} <select class="field-input" data-csg="${k}">${Object.entries(map).map(([v, x]) => `<option value="${v}"${v === t[k] ? " selected" : ""}>${e(x)}</option>`).join("")}</select></label>`;
  wrap.innerHTML = `
    <h4 class="csg-first">The account</h4>
    <div class="csg-grid">${sel("kind", "Kind", C.KINDS)}${txt("lender", t.kind === "lease" ? "Landlord" : "Lender")}${txt("borrower", t.kind === "lease" ? "Tenant" : "Borrower")}${txt("account", "Account number (last 4)")}
      ${d("signedOn", "Signed on")}${amt("balance", "Balance ($)")}${amt("monthly", t.kind === "lease" ? "Monthly rent ($)" : "Monthly payment ($)")}${sel("status", "Status", C.STATUS)}
      ${t.status !== "current" && t.status !== "paid" ? d("behindSince", "Behind since") : ""}${t.kind === "student" ? num("onTime", "On-time payments in a row") : ""}${sel("noticeGiven", "Got a “Notice to Cosigner”?", C.NOTICE)}</div>
    <h4>Payments you made</h4>
    <ul class="csg-list">${t.paid.map(x => `<li><span>${x.on ? `<strong>${e(x.on)}</strong> · ` : ""}${e(C.money(x.amount))}</span><button type="button" class="btn btn-sm" data-csg-del="${e(x.id)}" aria-label="Remove ${e(x.id)}">Remove</button></li>`).join("") || `<li class="csg-empty">None yet.</li>`}</ul>
    <div class="csg-add"><input type="date" class="field-input" id="csgOn" aria-label="Payment date"><input class="field-input" id="csgAmt" inputmode="decimal" placeholder="$" aria-label="Payment amount ($)"><button type="button" class="btn btn-sm" data-csg-act="pay">Add payment</button></div>
    ${A.paidByMe ? `<p class="csg-total">You've paid: <strong>${e(C.money(A.paidByMe))}</strong></p>` : ""}
    <h4>Requests</h4>
    <div class="csg-grid">${d("historyAskedOn", "Payment history asked for")}${d("historyGotOn", "Received")}${d("releaseAskedOn", "Release asked for")}${txt("releaseAnswer", "Their answer")}${d("borrowerAskedOn", "Asked the borrower on")}<label>Days to answer <input class="field-input" inputmode="numeric" data-csg="responseDays" value="${t.responseDays}"></label></div>
    <div class="csg-docs"><span>${t.docs.length ? `<strong>Documents: ${t.docs.map(u => e(journalExhibitLabel?.(u) || "(removed)")).join(", ")}</strong>` : "Add the contract, statements, notices and proof of your payments."}</span>
      <label class="btn btn-sm">Add documents<input type="file" multiple hidden class="csg-files" aria-label="Co-signer documents"></label></div>
    <div class="csg-actions"><button type="button" class="btn btn-primary" data-csg-doc="release">Draft: ask to be released</button><button type="button" class="btn" data-csg-doc="history">Draft: ask for the payment history</button><button type="button" class="btn" data-csg-doc="borrower">Draft: letter to the ${t.kind === "lease" ? "tenant" : "borrower"}</button></div>
    <div class="csg-links"><button type="button" class="btn-link" data-csg-open="collectors">Debt collector letters</button><button type="button" class="btn-link" data-csg-open="defense">Debt lawsuit defense</button><button type="button" class="btn-link" data-csg-open="credit">Credit report errors</button><button type="button" class="btn-link" data-csg-open="small">Small claims</button></div>
    <div class="csg-warn">${C.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openCosigner = async function openCosigner() {
  const C = Cosigner, wrap = document.createElement("div");
  wrap.className = "cosigner";
  const draw = () => renderCosigner(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  draw();
  wrap.addEventListener("change", async ev => {
    const x = ev.target;
    if (x.matches(".csg-files")) { const n = await addCosignerDocs(x.files); notify(`Added ${n} file${n === 1 ? "" : "s"}.`, "info"); draw(); return; }
    if (x.dataset.csg) done(C.set(caseData, { [x.dataset.csg]: x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.csgAct === "pay") done(C.addPayment(caseData, { on: wrap.querySelector("#csgOn").value, amount: wrap.querySelector("#csgAmt").value }));
    else if (b.dataset.csgDel) done(C.removePayment(caseData, b.dataset.csgDel));
    else if (b.dataset.csgDoc) { const r = draftCosignerDoc(b.dataset.csgDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.csgOpen) { wrap.closest("dialog")?.close(); ({ collectors: () => openDebtCollectors?.(), defense: () => openDebtDefense?.(), credit: () => openCreditDispute?.(), small: () => openSmallClaims?.() })[b.dataset.csgOpen]?.(); }
  });
  await openDialog({ title: "Co-signed a loan or lease", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
