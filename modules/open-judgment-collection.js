// Collecting a judgment (#455): the window with the judgment, interest and payments, the balance, the collection
// steps the court's rules list, post-judgment discovery and the debtor's public records. Logic in judgment-collection.js.
window.openJudgmentCollection = async function openJudgmentCollection() {
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const J = JudgmentCollection;
  const wrap = document.createElement("div");
  wrap.className = "jc";
  const debtorDefault = () => {
    const info = caseData.caseInfo || {};
    return PartySide.ourSide(caseData.partyRole) === "DEFENDANT" ? (info.plaintiff || "") : (info.defendant || "");
  };
  const draw = () => {
    const j = J.state(caseData);
    if (!j.against) j.against = String(debtorDefault()).split(/;| a\/k\/a /i)[0].trim();
    const b = J.balance(caseData, { today: today() });
    const s = J.steps(caseData);
    const forms = CourtForms.list(caseData);
    const formFor = step => step.form ? forms.find(f => f.title.toLowerCase().includes(step.form)) : null;
    wrap.innerHTML = `
      <div class="jc-grid" role="group" aria-label="The judgment">
        <label>Against <input class="field-input" data-f="against" value="${esc(j.against || "")}"></label>
        <label>Entered on <input class="field-input" type="date" data-f="enteredOn" value="${esc(j.enteredOn || "")}"></label>
        <label>Amount <input class="field-input" inputmode="decimal" data-f="amount" value="${j.amount ? (j.amount / 100).toFixed(2) : ""}" placeholder="0.00"></label>
        <label>Costs awarded <input class="field-input" inputmode="decimal" data-f="costs" value="${j.costs ? (j.costs / 100).toFixed(2) : ""}" placeholder="0.00"></label>
        <label>Interest rate, % a year <input class="field-input" inputmode="decimal" data-f="rate" value="${j.rate || ""}" placeholder="from the judgment or statute"></label>
        <label class="jc-wide">Where the rate comes from <input class="field-input" data-f="rateSource" value="${esc(j.rateSource || "")}" placeholder="${esc(s.rules.rate)}"></label>
      </div>
      <div class="jc-balance" aria-live="polite">
        <div><span>Balance today</span><strong>${J.money(b.balance)}</strong></div>
        <div><span>Interest so far</span><strong>${J.money(b.interest)}</strong></div>
        <div><span>Paid</span><strong>${J.money(b.paid)}</strong></div>
        <div><span>Interest per day</span><strong>${J.money(b.perDay)}</strong></div>
      </div>
      <h3>Payments received</h3>
      <table class="jc-table"><thead><tr><th>Date</th><th>Amount</th><th>To interest</th><th>To principal</th><th>Balance after</th><th></th></tr></thead><tbody>
        ${b.rows.map(r => `<tr><td>${esc(r.on)}</td><td>${J.money(r.amount)}${r.note ? ` <span class="muted">${esc(r.note)}</span>` : ""}</td><td>${J.money(r.toInterest)}</td><td>${J.money(r.toPrincipal)}</td><td>${J.money(r.balance)}</td><td><button type="button" class="btn btn-sm btn-ghost" data-remove="${esc(r.id)}" aria-label="Remove the payment of ${J.money(r.amount)} on ${esc(r.on)}">Remove</button></td></tr>`).join("") || `<tr><td colspan="6" class="muted">None yet.</td></tr>`}
      </tbody></table>
      <div class="jc-row" role="group" aria-label="Add a payment">
        <label>Date <input class="field-input" type="date" data-pay="on" value="${today()}"></label>
        <label>Amount <input class="field-input" inputmode="decimal" data-pay="amount" placeholder="0.00"></label>
        <label>Note <input class="field-input" data-pay="note" placeholder="check, garnishment…"></label>
        <button type="button" class="btn btn-sm" data-add-payment>Add payment</button>
      </div>
      <h3>Collection steps ${s.rules.known ? "from the rules" : "(general; check your state's rules)"}</h3>
      <ol class="jc-steps">${s.steps.map(st => {
        const f = formFor(st);
        return `<li class="${st.done ? "is-done" : ""}"><strong>${esc(st.title)}</strong> <p>${esc(st.text)}${st.cite ? ` <span class="jc-cite">(${esc(st.cite)})</span>` : ""}</p>
          <div class="jc-row">
            ${st.id === "discovery" ? `<button type="button" class="btn btn-sm" data-discovery>Draft asset discovery</button>` : ""}
            ${f ? `<button type="button" class="btn btn-sm" data-form="${esc(f.id)}">Fill the court's form: ${esc(f.title)}</button>` : ""}
            <label>Done on <input type="date" class="field-input" data-step="${esc(st.id)}" value="${esc(st.done)}"></label>
          </div></li>`;
      }).join("")}
      ${s.renewal ? `<li class="${s.renewal.done ? "is-done" : ""}"><strong>Renew before ${esc(s.renewal.due)}</strong><p>${esc(s.renewal.text)} <span class="jc-cite">(${esc(s.renewal.cite)})</span></p>
          <div class="jc-row"><label>Done on <input type="date" class="field-input" data-step="renew" value="${esc(s.renewal.done)}"></label></div></li>` : ""}
      </ol>
      <div class="jc-row"><button type="button" class="btn btn-sm" data-satisfy>Paid? Clear the record</button><button type="button" class="btn btn-sm" data-debtor>Public records on ${esc(j.against || "the debtor")}: property and businesses</button></div>
      <p class="field-hint">These are the steps the rules data lists, entered from memory; check your court's rules and forms, and the debtor's exemptions, before acting. This is information, not legal advice.</p>`;
  };
  const save = () => { saveCaseState(); renderAll?.(); };
  wrap.addEventListener("change", ev => {
    const f = ev.target.closest("[data-f]");
    if (f) { J.set(caseData, { [f.dataset.f]: f.value }); save(); return draw(); }
    const st = ev.target.closest("[data-step]");
    if (st) { J.markStep(caseData, st.dataset.step, st.value); save(); return draw(); }
  });
  wrap.addEventListener("click", async ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.matches("[data-add-payment]")) {
      const val = k => wrap.querySelector(`[data-pay="${k}"]`).value;
      const out = J.addPayment(caseData, { on: val("on"), amount: val("amount"), note: val("note") });
      if (out.error) return notify(out.error, "error");
      save(); return draw();
    }
    if (b.matches("[data-remove]")) { J.removePayment(caseData, b.dataset.remove); save(); return draw(); }
    if (b.matches("[data-discovery]")) {
      const requester = String(caseData.caseInfo?.counselName || (PartySide.ourSide(caseData.partyRole) === "DEFENDANT" ? caseData.caseInfo?.defendant : caseData.caseInfo?.plaintiff) || "").split(/;| a\/k\/a /i)[0].trim();
      createDraft("post-judgment-discovery", "Post-Judgment Interrogatories and Requests for Production", J.discoveryHtml(caseData, { requester }));
      saveCaseState();
      return notify("Saved the asset discovery in Drafts.", "success");
    }
    if (b.matches("[data-satisfy]")) { b.closest("dialog")?.close("close"); return openSatisfaction(); }
    if (b.matches("[data-form]")) { b.closest("dialog")?.close("close"); return openCourtForms(b.dataset.form); }
    if (b.matches("[data-debtor]")) {
      const name = J.state(caseData).against;
      if (!name) return notify("Enter who the judgment is against first.", "info");
      const out = People.add(caseData, { name, role: "Party" });
      if (out.error) return notify(out.error, "error");
      saveCaseState();
      b.closest("dialog")?.close("close");
      return openPublicRecords(out.person.id);
    }
  });
  draw();
  await openDialog({ title: "Collect a judgment", content: wrap, actions: [{ label: "Close", value: "close", variant: "primary" }] });
};
