// Function Module: Debt relief company fees (#1022). The contract, enrolled debts, fees, the dedicated account,
// documents (exhibits) and drafts. Logic in debt-relief.js.
window.drfEsc = function drfEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts a cancellation and refund demand ("cancel"), an account release request ("release") or an FTC and attorney general complaint ("complaint") */
window.draftDebtReliefDoc = function draftDebtReliefDoc(which = "cancel") {
  const D = DebtRelief, t = D.read(caseData), name = getDocumentContext?.().activeParty?.name || "", company = t.company || "debt relief company";
  const [title, html] = which === "cancel" ? [`Cancellation and refund demand: ${company}`, D.cancelHtml(caseData, { name })]
    : which === "release" ? [`Dedicated account release: ${t.accountHolder || company}`, D.releaseHtml(caseData, { name })]
    : which === "complaint" ? [`FTC and attorney general complaint: ${company}`, D.complaintHtml(caseData, { name })] : [];
  if (!title) return { error: "Document is cancel, release or complaint." };
  if (!t.company) return { error: "Enter the company first." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

/** Files the contract, account statements and settlement letters as exhibits tagged debt-relief */
window.addDebtReliefDocs = async function addDebtReliefDocs(files) {
  const D = DebtRelief;
  if (!files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  const company = D.read(caseData).company;
  for (const ex of added) { CaseDocs.addTag(caseData, ex, D.TAG); ex.debtRelief = { company, at: new Date().toISOString() }; }
  D.attachDocs(caseData, added.map(e => journalExhibitUid(e)));
  saveCaseState();
  renderAll();
  return added.length;
};

window.renderDebtRelief = function renderDebtRelief(wrap) {
  const D = DebtRelief, e = drfEsc, t = D.read(caseData), A = D.analysis(caseData);
  const opts = (map, cur, blank) => `${blank ? `<option value="">${e(blank)}</option>` : ""}${Object.entries(map).map(([v, x]) => `<option value="${v}"${v === cur ? " selected" : ""}>${e(x)}</option>`).join("")}`;
  const inp = (k, l, type = "text", val = t[k]) => `<label class="drf-mini">${l}<input${type === "date" ? ' type="date"' : type === "num" ? ' inputmode="decimal"' : ""} class="field-input" data-drf="${k}" value="${e(val || "")}"></label>`;
  const dInp = (x, k, l, type) => `<label class="drf-mini">${l}<input${type === "date" ? ' type="date"' : ' inputmode="decimal"'} class="field-input" data-drf-id="${e(x.id)}" data-drf-field="${k}" value="${type === "money" ? (x[k] ? (x[k] / 100).toFixed(2) : "") : e(x[k])}"></label>`;
  const flag = (on, s) => (on ? ` <em class="drf-near">${s}</em>` : "");
  const settlement = t.kind === "settlement";
  wrap.innerHTML = `
    <div class="drf-fields">${inp("company", "Company")}<label class="drf-mini">Type<select class="field-input" data-drf="kind">${opts(D.KINDS, t.kind)}</select></label>${inp("signedOn", "Signed on", "date")}
      ${settlement ? inp("feePct", "Fee in contract (% of enrolled debt)", "num") : inp("doneOn", "Work completed on", "date")}${inp("canceledOn", "Canceled on", "date")}
      ${settlement ? `${inp("accountHolder", "Dedicated account provider")}${inp("balance", "Account balance ($)", "num", t.balance ? (t.balance / 100).toFixed(2) : "")}${inp("releaseAskedOn", "Asked for the funds", "date")}` : ""}</div>
    ${t.fees.length ? `<p class="drf-total">Fees taken: <strong>${e(D.money(A.total))}</strong>${A.earlyTotal ? `, of which <strong>${e(D.money(A.earlyTotal))}</strong> too early` : ""}${flag(A.fundsHeld, "account funds not released")}</p>` : ""}
    ${settlement ? `<h4 class="drf-first">Enrolled debts</h4>
    <ul class="drf-list">${t.debts.map(x => `<li><div class="drf-row"><span><strong>${e(x.id)}</strong> ${e(x.creditor)}: ${e(D.money(x.enrolled))}${flag(A.overContract.includes(x.id), "fees above contract")}${flag(A.sued.includes(x.id), "sued")}</span><button type="button" class="btn btn-sm" data-drf-del="${e(x.id)}" aria-label="Remove ${e(x.id)}">Remove</button></div>
      <div class="drf-fields"><label class="drf-mini">Status<select class="field-input" data-drf-id="${e(x.id)}" data-drf-field="status">${opts(D.DEBT_STATUS, x.status)}</select></label>${dInp(x, "settledOn", "Settled on", "date")}${dInp(x, "settledFor", "Settled for ($)", "money")}${dInp(x, "suedOn", "Sued on", "date")}</div></li>`).join("") || `<li class="drf-empty">None yet.</li>`}</ul>
    <div class="drf-add"><input class="field-input" id="drfCreditor" placeholder="Creditor" aria-label="Creditor"><input class="field-input drf-short" id="drfEnrolled" inputmode="decimal" placeholder="Enrolled $" aria-label="Amount enrolled"><button type="button" class="btn btn-sm" data-drf-act="debt">Add</button></div>` : ""}
    <h4${settlement ? "" : ' class="drf-first"'}>Fees taken</h4>
    <ul class="drf-list">${t.fees.map(x => { const d = t.debts.find(y => y.id === x.debt); return `<li><div class="drf-row"><span><strong>${e(x.id)}</strong> ${e(x.date)}: ${e(D.money(x.amount))}${d ? ` for ${e(d.creditor)}` : ""}${flag(A.early.includes(x.id), settlement ? "before settlement" : "before work done")}</span><button type="button" class="btn btn-sm" data-drf-del="${e(x.id)}" aria-label="Remove ${e(x.id)}">Remove</button></div></li>`; }).join("") || `<li class="drf-empty">None yet.</li>`}</ul>
    <div class="drf-add"><label class="drf-mini">Fee date<input type="date" class="field-input" id="drfFeeDate"></label><input class="field-input drf-short" id="drfFee" inputmode="decimal" placeholder="Fee $" aria-label="Fee amount">
      ${settlement ? `<label class="drf-mini">For debt<select class="field-input" id="drfFor"><option value="">Not stated</option>${t.debts.map(x => `<option value="${e(x.id)}">${e(x.id)} ${e(x.creditor)}</option>`).join("")}</select></label>` : ""}<button type="button" class="btn btn-sm" data-drf-act="fee">Add</button></div>
    <div class="drf-docs"><span>${t.docs.length ? `<strong>Documents: ${t.docs.map(u => e(journalExhibitLabel?.(u) || "(removed)")).join(", ")}</strong>` : "Add the contract, dedicated account statements, settlement letters and any lawsuit papers."}</span>
      <label class="btn btn-sm">Add documents<input type="file" multiple hidden class="drf-files" aria-label="Debt relief documents"></label></div>
    <div class="drf-actions"><button type="button" class="btn btn-primary" data-drf-doc="cancel">Draft: cancel and demand refund</button>${settlement ? `<button type="button" class="btn${A.fundsHeld ? " btn-primary" : ""}" data-drf-doc="release">Draft: release account funds</button>` : ""}<button type="button" class="btn" data-drf-doc="complaint">Draft: FTC and attorney general complaint</button></div>
    <div class="drf-links"><button type="button" class="btn-link" data-drf-open="debt">Debt collection</button><button type="button" class="btn-link" data-drf-open="credit">Credit report error</button><button type="button" class="btn-link" data-drf-open="deadlines">Deadlines</button></div>
    <div class="drf-warn">${D.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openDebtRelief = async function openDebtRelief() {
  const D = DebtRelief, wrap = document.createElement("div");
  wrap.className = "debt-relief";
  // Redraw keeps what's half typed in the add rows and the field that has focus, so clicking from one field
  // to the next after a change doesn't lose the click.
  const keyOf = el => !el || !wrap.contains(el) ? "" : el.id ? `#${el.id}` : el.dataset.drf ? `[data-drf="${el.dataset.drf}"]`
    : el.dataset.drfId ? `[data-drf-id="${el.dataset.drfId}"][data-drf-field="${el.dataset.drfField}"]` : "";
  const draw = () => {
    const typed = [...wrap.querySelectorAll(".drf-add [id]")].map(el => [el.id, el.value]), focus = keyOf(document.activeElement);
    renderDebtRelief(wrap);
    for (const [id, val] of typed) { const el = wrap.querySelector(`#${id}`); if (el && val && el.tagName !== "SELECT") el.value = val; }
    if (focus) wrap.querySelector(focus)?.focus();
  };
  const done = (r, later) => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); later ? setTimeout(draw, 0) : draw(); };
  const v = id => wrap.querySelector(`#${id}`)?.value || "";
  draw();
  wrap.addEventListener("change", async ev => {
    const x = ev.target;
    if (x.matches(".drf-files")) { const n = await addDebtReliefDocs(x.files); notify(`Added ${n} file${n === 1 ? "" : "s"}.`, "info"); draw(); return; }
    if (x.dataset.drfId) done(D.updateDebt(caseData, x.dataset.drfId, { [x.dataset.drfField]: x.value }), true);
    else if (x.dataset.drf) done(D.set(caseData, { [x.dataset.drf]: x.value }), true);
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.drfAct) {
      const r = b.dataset.drfAct === "debt" ? D.addDebt(caseData, { creditor: v("drfCreditor"), enrolled: v("drfEnrolled") })
        : D.addFee(caseData, { date: v("drfFeeDate"), amount: v("drfFee"), debt: v("drfFor") });
      if (r.error) return notify(r.error, "error");
      saveCaseState(); renderDebtRelief(wrap);
    }
    else if (b.dataset.drfDel) done(D.remove(caseData, b.dataset.drfDel));
    else if (b.dataset.drfDoc) { const r = draftDebtReliefDoc(b.dataset.drfDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.drfOpen) { wrap.closest("dialog")?.close(); ({ debt: () => openDebtDefense?.(), credit: () => openCreditDispute?.(), deadlines: () => openDeadlines?.() })[b.dataset.drfOpen]?.(); }
  });
  await openDialog({ title: "Debt relief company fees", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
