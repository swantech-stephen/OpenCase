// Function Module: Credit report errors (#785). Each wrong item, a dispute to each bureau and the furnisher, the 30
// (or 45) days to answer, the results, and the letters. Logic in credit-dispute.js.
window.cdDate = function cdDate(d) { return /^\d{4}-\d{2}-\d{2}$/.test(String(d || "")) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : ""; };

/** Drafts the dispute letter to a bureau or furnisher for the items it reports; returns { title } or { error } */
window.draftCreditDispute = function draftCreditDispute(to) {
  const s = CreditDispute.read(caseData);
  const items = s.items.filter(i => to in CreditDispute.BUREAUS ? !i.bureaus.length || i.bureaus.includes(to) : `furnisher:${i.furnisher}` === to);
  if (!items.length) return { error: "No wrong items for that recipient yet." };
  const info = caseData.caseInfo || {}, ctx = getDocumentContext();
  const name = to in CreditDispute.BUREAUS ? CreditDispute.BUREAUS[to] : to.replace(/^furnisher:/, "");
  const title = `Credit dispute letter to ${name}`;
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${CreditDispute.letterHtml(caseData, { to, itemIds: items.map(i => i.id), name: ctx.activeParty || "", address: info.filerAddress || "" })}</div>`);
  saveCaseState();
  return { title };
};

window.renderCreditDispute = function renderCreditDispute(wrap) {
  const C = CreditDispute, e = esc, s = C.read(caseData), list = C.disputes(caseData);
  const targets = [...Object.keys(C.BUREAUS), ...[...new Set(s.items.map(i => i.furnisher))].map(f => `furnisher:${f}`)];
  const tLabel = t => C.BUREAUS[t] || t.replace(/^furnisher:/, "") + " (furnisher)";
  wrap.innerHTML = `
    <p class="field-hint">Something wrong on your credit report? Dispute it in writing with each bureau that shows it, and with the company that reported it. They have 30 days to investigate once they receive it.</p>
    ${window.creditReportsHtml ? creditReportsHtml() : ""}
    <h3 class="cd-h">Wrong items</h3>
    <ul class="cd-items">${s.items.map(i => `<li><strong>${e(i.furnisher)}</strong>${i.account ? ` <span class="cd-acct">${e(i.account)}</span>` : ""} · ${e(C.PROBLEMS[i.problem])} · ${e(i.bureaus.map(b => C.BUREAUS[b]).join(", ") || "bureaus not entered")}${i.proof ? `<div class="field-hint">${e(i.proof)}</div>` : ""} <button type="button" class="btn btn-small" data-cd-remove="${e(i.id)}" aria-label="Remove">×</button></li>`).join("") || `<li class="field-hint">None yet.</li>`}</ul>
    <div class="cd-grid">
      <label>Company that reported it <input class="field-input" data-cd-new="furnisher" placeholder="Capital Bank"></label>
      <label>Account (last 4) <input class="field-input" data-cd-new="account"></label>
      <label>What's wrong <select class="field-input" data-cd-new="problem">${Object.entries(C.PROBLEMS).map(([k, l]) => `<option value="${k}">${e(l)}</option>`).join("")}</select></label>
      <label>Found it on <input type="date" class="field-input" data-cd-new="discoveredOn"></label>
      <fieldset class="cd-bureaus"><legend>Shows on</legend>${Object.entries(C.BUREAUS).map(([k, l]) => `<label><input type="checkbox" data-cd-bureau="${k}"> ${e(l)}</label>`).join("")}</fieldset>
      <label class="cd-wide">Proof (what shows it's wrong) <input class="field-input" data-cd-new="proof" placeholder="Paid in full 3/2025, receipt attached"></label>
      <button type="button" class="btn" data-cd-add>Add item</button>
    </div>
    ${s.items.length ? `
    <h3 class="cd-h">Disputes sent</h3>
    <ul class="cd-disputes">${list.map(d => `<li class="${d.overdue ? "is-late" : ""}"><strong>${e(d.toLabel)}</strong> sent ${e(cdDate(d.sentOn))} · answer due ${e(cdDate(d.due))}${d.estimated ? " (est.)" : ""}
      <label>Received <input type="date" class="field-input" data-cd-dispute="${e(d.id)}" data-cd-field="receivedOn" value="${e(d.receivedOn)}"></label>
      <label>Result <select class="field-input" data-cd-dispute="${e(d.id)}" data-cd-field="result">${Object.entries(C.RESULTS).map(([k, l]) => `<option value="${k}"${k === d.result ? " selected" : ""}>${e(l)}</option>`).join("")}</select></label></li>`).join("") || `<li class="field-hint">None yet. Draft a letter, send it by certified mail (or online), then record it here.</li>`}</ul>
    <div class="cd-grid">
      <label>Sent to <select class="field-input" data-cd-to>${targets.map(t => `<option value="${e(t)}">${e(tLabel(t))}</option>`).join("")}</select></label>
      <label>Sent on <input type="date" class="field-input" data-cd-sent></label>
      <button type="button" class="btn" data-cd-record>Record dispute</button>
      <button type="button" class="btn btn-primary" data-cd-draft>Draft the letter</button>
    </div>` : ""}
    <div class="cd-warn">${C.warnings(caseData).map(x => `<p>${e(x)}</p>`).join("")}</div>
    <p class="field-hint">Federal law (the Fair Credit Reporting Act); some states add more. Information, not legal advice.</p>`;
};

window.openCreditDispute = async function openCreditDispute() {
  const wrap = document.createElement("div");
  wrap.className = "credit-dispute";
  const draw = () => renderCreditDispute(wrap);
  draw();
  const done = r => { if (r && r.error) return notify(r.error, "error"); saveCaseState(); draw(); };
  wrap.addEventListener("change", ev => {
    const t = ev.target;
    if (t.dataset.crBureau) return done(CreditReport.setBureau(caseData, t.dataset.crBureau, t.value));
    if (t.dataset.cdDispute) done(CreditDispute.updateDispute(caseData, t.dataset.cdDispute, { [t.dataset.cdField]: t.value }));
  });
  wrap.addEventListener("click", async ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.closest(".cr-section")) { await handleCreditReportClick(b, wrap, draw); return; }
    const v = k => wrap.querySelector(`[data-cd-new="${k}"]`).value;
    if (b.hasAttribute("data-cd-add")) {
      done(CreditDispute.addItem(caseData, { furnisher: v("furnisher"), account: v("account"), problem: v("problem"), discoveredOn: v("discoveredOn"), proof: v("proof"), bureaus: [...wrap.querySelectorAll("[data-cd-bureau]:checked")].map(i => i.dataset.cdBureau) }));
    } else if (b.dataset.cdRemove) {
      CreditDispute.removeItem(caseData, b.dataset.cdRemove); done();
    } else if (b.hasAttribute("data-cd-record") || b.hasAttribute("data-cd-draft")) {
      const to = wrap.querySelector("[data-cd-to]").value;
      if (b.hasAttribute("data-cd-draft")) { const r = draftCreditDispute(to); if (r.error) return notify(r.error, "error"); return notify(`Drafted "${r.title}".`, "success"); }
      const s = CreditDispute.read(caseData);
      const ids = s.items.filter(i => to in CreditDispute.BUREAUS ? !i.bureaus.length || i.bureaus.includes(to) : `furnisher:${i.furnisher}` === to).map(i => i.id);
      done(CreditDispute.addDispute(caseData, { to, itemIds: ids, sentOn: wrap.querySelector("[data-cd-sent]").value }));
    }
  });
  await openDialog({ title: "Credit report errors", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
