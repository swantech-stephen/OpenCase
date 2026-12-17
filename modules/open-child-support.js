// Function Module: Child support change (#820). The order, incomes then and now, parenting days, the state's test,
// proof to gather, and drafts. Logic in child-support.js.
window.csEsc = function csEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the petition outline ("petition") or the agency review request ("review"); returns { title } or { error } */
window.draftChildSupportDoc = function draftChildSupportDoc(which = "petition") {
  const C = ChildSupport, t = C.read(caseData);
  if (!t.orderAmount && !t.orderOn) return { error: "Enter the current order first." };
  const name = getDocumentContext?.().activeParty?.name || "";
  const [kind, title, html] = which === "petition" ? ["motion", "Outline: petition to modify child support", C.petitionOutlineHtml(caseData)]
    : which === "review" ? ["letter", "Request for child support review", C.reviewRequestHtml(caseData, { name })] : [];
  if (!title) return { error: "Document is petition or review." };
  createDraft(kind, title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.renderChildSupport = function renderChildSupport(wrap) {
  const C = ChildSupport, e = csEsc, t = C.read(caseData), x = C.changes(caseData);
  const amt = c => (c ? (c / 100).toFixed(2) : "");
  const pct = v => (v == null ? "" : `${v > 0 ? "+" : ""}${v}%`);
  const row = (k, label) => `<tr><th scope="row">${label}</th><td><input class="field-input" data-cs-side="then:${k}" value="${k === "days" ? (t.then[k] || "") : amt(t.then[k])}" inputmode="decimal"></td>
    <td><input class="field-input" data-cs-side="now:${k}" value="${k === "days" ? (t.now[k] || "") : amt(t.now[k])}" inputmode="decimal"></td><td class="cs-diff">${k === "me" || k === "other" ? e(pct(x[k])) : k === "days" ? (x.days ? `${x.days > 0 ? "+" : ""}${x.days}` : "") : x[k] ? e(C.money(x[k])) : ""}</td></tr>`;
  wrap.innerHTML = `
    <p class="field-hint">Incomes are monthly, before taxes. The state's calculator or the child support agency figures the new amount; enter its result to compare.</p>
    <div class="cs-grid">
      <label>State <select class="field-input" data-cs="state"><option value="">Choose…</option>${Object.entries(C.STATES).map(([k, s]) => `<option value="${k}"${t.state === k ? " selected" : ""}>${e(s.name)}</option>`).join("")}</select></label>
      <label>County <input class="field-input" data-cs="county" value="${e(t.county)}"></label>
      <label>I am the <select class="field-input" data-cs="role"><option value="payer"${t.role === "payer" ? " selected" : ""}>Parent who pays</option><option value="receiver"${t.role === "receiver" ? " selected" : ""}>Parent who receives</option></select></label>
      <label>Children <input class="field-input" data-cs="children" value="${t.children || ""}" inputmode="numeric"></label>
      <label>Order date <input type="date" class="field-input" data-cs="orderOn" value="${e(t.orderOn)}"></label>
      <label>Order amount a month <input class="field-input" data-cs="orderAmount" value="${amt(t.orderAmount)}" inputmode="decimal"></label>
      <label>Calculator amount now <input class="field-input" data-cs="worksheetAmount" value="${amt(t.worksheetAmount)}" inputmode="decimal"></label>
      <label>Hearing <input type="date" class="field-input" data-cs="hearingOn" value="${e(t.hearingOn)}"></label></div>
    <table class="cs-table"><thead><tr><th></th><th scope="col">At the order</th><th scope="col">Now</th><th scope="col">Change</th></tr></thead><tbody>
      ${row("me", "My income")}${row("other", "Other parent's income")}${row("days", "My parenting days a year")}${row("insurance", "Children's health insurance")}${row("childCare", "Child care")}</tbody></table>
    ${x.guidelinePct != null ? `<p class="cs-total">Calculator amount vs. the order: <strong>${e(pct(x.guidelinePct))}</strong> (${e(C.money(Math.abs(x.guidelineDiff)))} a month ${x.guidelineDiff > 0 ? "more" : "less"})${x.meetsPct === true ? " — meets the state's figure" : x.meetsPct === false ? " — under the state's figure" : ""}.</p>` : ""}
    <label class="cs-reason">What changed <textarea class="field-input" data-cs="reason" rows="2">${e(t.reason)}</textarea></label>
    <h3 class="cs-h">Proof to gather</h3>
    <ul class="cs-list">${t.proof.map(p => `<li><label class="cs-check"><input type="checkbox" data-cs-proof="${e(p.id)}"${p.done ? " checked" : ""}> ${e(p.label)}</label></li>`).join("") || '<li class="field-hint">Pick the state to see the list.</li>'}</ul>
    <div class="cs-actions">
      <button type="button" class="btn btn-primary" data-cs-doc="petition">Draft: petition outline</button>
      <button type="button" class="btn" data-cs-doc="review">Draft: ask the agency for a review</button>
    </div>
    <div class="cs-warn">${C.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>
    <p class="field-hint">Check the current guidelines and the court's forms. Information, not legal advice.</p>`;
};

window.openChildSupport = async function openChildSupport() {
  const C = ChildSupport, wrap = document.createElement("div");
  wrap.className = "child-support";
  const draw = () => renderChildSupport(wrap);
  draw();
  const done = r => { if (r && r.error) return notify(r.error, "error"); saveCaseState(); draw(); };
  wrap.addEventListener("change", ev => {
    const el = ev.target;
    if (el.dataset.cs) done(C.set(caseData, { [el.dataset.cs]: el.value }));
    else if (el.dataset.csSide) { const [when, k] = el.dataset.csSide.split(":"); done(C.set(caseData, { [when]: { [k]: k === "days" ? (el.value || 0) : el.value } })); }
    else if (el.dataset.csProof) done(C.toggleProof(caseData, el.dataset.csProof, el.checked));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button[data-cs-doc]");
    if (!b) return;
    const r = draftChildSupportDoc(b.dataset.csDoc);
    r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success");
  });
  await openDialog({ title: "Child support change", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
