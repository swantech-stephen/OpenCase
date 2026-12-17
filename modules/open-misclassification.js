// Function Module: Worker misclassified as an independent contractor (#913). The company, the questions agencies ask
// about the work, pay and hours, and drafts. Logic in misclassification.js.
window.mclEsc = function mclEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the SS-8 worksheet ("ss8") or the summary for the labor agency ("agency") */
window.draftMisclassificationDoc = function draftMisclassificationDoc(which = "agency") {
  const M = Misclassification;
  const name = getDocumentContext?.().activeParty?.name || "";
  const [title, html] = which === "ss8" ? ["Worksheet for IRS Form SS-8", M.ss8Html(caseData, { name })]
    : which === "agency" ? ["Worker status summary for the labor agency", M.agencyHtml(caseData, { name })] : [];
  if (!title) return { error: "Document is ss8 or agency." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.renderMisclassification = function renderMisclassification(wrap) {
  const M = Misclassification, e = mclEsc, t = M.read(caseData), L = M.lean(caseData), P = M.payCheck(caseData);
  const inp = (k, label, type = "text") => `<label>${label} <input${type === "date" ? ' type="date"' : ""} class="field-input" data-mcl="${k}" value="${e(t[k])}"></label>`;
  const groups = [...new Set(M.FACTORS.map(f => f.group))];
  wrap.innerHTML = `
    <h4 class="mcl-first">The work</h4>
    <div class="mcl-grid">${inp("company", "Company")}${inp("address", "Company address")}${inp("role", "What I do for them")}${inp("state", "State (two letters)")}
      ${inp("startedOn", "Started", "date")}${inp("endedOn", "Ended (if it did)", "date")}${inp("contract", "Written contract? What it calls me")}${inp("ss8SentOn", "SS-8 sent to the IRS", "date")}
      ${inp("claimFiledOn", "Wage claim filed", "date")}</div>
    <h4>How the work is done</h4>
    ${groups.map(g => `<fieldset class="mcl-group"><legend>${e(g)}</legend>${M.FACTORS.filter(f => f.group === g).map(f => `<div class="mcl-q"><span>${e(f.q)}</span>
      <select class="field-input" data-mcl-answer="${f.key}" aria-label="${e(f.q)}"><option value="">—</option><option value="yes"${t.answers[f.key] === "yes" ? " selected" : ""}>Yes</option><option value="no"${t.answers[f.key] === "no" ? " selected" : ""}>No</option></select></div>`).join("")}</fieldset>`).join("")}
    <div class="mcl-info"><div class="mcl-lean"><span>Answered <strong>${L.answered}</strong> of ${L.total}</span><span>Toward employee <strong>${L.employee}</strong></span><span>Toward contractor <strong>${L.contractor}</strong></span><span>${e(L.summary)}</span></div></div>
    <h4>Pay and hours</h4>
    ${P.length ? `<table class="mcl-lines"><thead><tr><th>Period</th><th>Paid</th><th>Hours</th><th>Expenses</th><th>Per hour</th><th></th></tr></thead><tbody>${P.map(x => `<tr class="${x.belowMin ? "mcl-low" : ""}"><td>${e(x.from)} – ${e(x.to)}</td><td class="mcl-amt">${e(M.money(x.paid))}</td><td>${x.hours || ""}</td><td class="mcl-amt">${x.expenses ? e(M.money(x.expenses)) : ""}</td><td class="mcl-amt">${x.hourly ? e(M.money(x.hourly)) : ""}</td><td><button type="button" class="btn btn-sm" data-mcl-remove="${e(x.id)}" aria-label="Remove period from ${e(x.from)}">Remove</button></td></tr>`).join("")}</tbody></table>` : ""}
    <div class="mcl-add">
      <input type="date" class="field-input" data-pay="from" aria-label="Period from">
      <input type="date" class="field-input" data-pay="to" aria-label="Period to">
      <input class="field-input" data-pay="paid" inputmode="decimal" placeholder="Paid ($)" aria-label="Paid">
      <input class="field-input" data-pay="hours" inputmode="decimal" placeholder="Hours worked" aria-label="Hours worked">
      <input class="field-input" data-pay="expenses" inputmode="decimal" placeholder="My expenses ($): gas, phone, tools" aria-label="My expenses">
      <button type="button" class="btn" data-mcl-add-pay>Add pay period</button></div>
    <div class="mcl-actions">
      <button type="button" class="btn btn-primary" data-mcl-doc="agency">Draft: summary for the labor agency</button>
      <button type="button" class="btn" data-mcl-doc="ss8">Draft: SS-8 worksheet</button></div>
    <div class="mcl-links">
      <button type="button" class="btn-link" data-mcl-open="wage">Unpaid wages</button>
      <button type="button" class="btn-link" data-mcl-open="unemployment">Unemployment appeal</button>
      <button type="button" class="btn-link" data-mcl-open="workcomp">Workers' comp</button></div>
    <div class="mcl-warn">${M.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openMisclassification = async function openMisclassification() {
  const M = Misclassification, wrap = document.createElement("div");
  wrap.className = "misclassification";
  const draw = () => renderMisclassification(wrap);
  const done = (r, whole = true) => {
    if (r && r.error) { notify(r.error, "error"); return; }
    saveCaseState();
    if (whole) { draw(); return; }
    const fresh = document.createElement("div"); renderMisclassification(fresh);
    ["mcl-info", "mcl-warn"].forEach(c => { const a = wrap.querySelector("." + c), b = fresh.querySelector("." + c); if (a && b) a.innerHTML = b.innerHTML; });
  };
  draw();
  wrap.addEventListener("input", ev => {
    const x = ev.target;
    if (x.dataset.mcl && x.tagName === "INPUT" && x.type !== "date") M.set(caseData, { [x.dataset.mcl]: x.value });
  });
  wrap.addEventListener("change", ev => {
    const x = ev.target;
    if (x.dataset.mcl) done(M.set(caseData, { [x.dataset.mcl]: x.value }), false);
    else if (x.dataset.mclAnswer) done(M.answer(caseData, { [x.dataset.mclAnswer]: x.value }), false);
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if ("mclAddPay" in b.dataset) { const f = {}; wrap.querySelectorAll(".mcl-add [data-pay]").forEach(i => { f[i.dataset.pay] = i.value; }); done(M.addPay(caseData, f)); }
    else if (b.dataset.mclRemove) done(M.removePay(caseData, b.dataset.mclRemove));
    else if (b.dataset.mclDoc) { const r = draftMisclassificationDoc(b.dataset.mclDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.mclOpen) { wrap.closest("dialog")?.close(); ({ wage: () => openWageClaim?.(), unemployment: () => openUnemploymentAppeal?.(), workcomp: () => openWorkersComp?.() })[b.dataset.mclOpen]?.(); }
  });
  await openDialog({ title: "Misclassified as a contractor", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
