// Function Module: Security deposit (#784). The deposit, the landlord's deadline, each deduction, the demand letter,
// the small claims statement and the amount in Damages. Logic in security-deposit.js.

/** Keeps one "Rent and housing" line in Damages at the amount claimed; returns it */
window.syncDepositDamages = function syncDepositDamages() {
  const s = SecurityDeposit.state(caseData), t = SecurityDeposit.totals(caseData), d = Damages.state(caseData);
  const line = d.lines.find(l => l.id === s.damagesLineId);
  if (!t.claim) { if (line) d.lines = d.lines.filter(l => l !== line); s.damagesLineId = ""; return 0; }
  const description = `Security deposit withheld${s.landlord ? ` by ${s.landlord}` : ""}`;
  if (line) Object.assign(line, { amount: t.claim, description, proposed: false });
  else s.damagesLineId = Damages.addLine(caseData, { category: "Rent and housing", description, amount: t.claim, date: s.movedOutOn || "" }).id;
  return t.claim;
};

/** kind "demand" or "claim"; returns { title } or { error } */
window.draftSecurityDeposit = function draftSecurityDeposit(kind = "demand") {
  const s = SecurityDeposit.read(caseData), t = SecurityDeposit.totals(caseData);
  if (!t.deposit) return { error: "Enter the deposit amount first." };
  if (!t.claim) return { error: "By these numbers nothing is owed back yet. Mark the charges you dispute." };
  const ctx = getDocumentContext();
  if (kind === "claim") {
    const title = "Statement of claim: security deposit";
    createDraft("complaint", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.8; padding: 20px;"><h2 style="text-align: center; font-size: 13pt;">STATEMENT OF CLAIM</h2><p>${esc(SecurityDeposit.claimText(caseData))}</p>${SecurityDeposit.deductionsTable(caseData)}</div>`);
    saveCaseState();
    return { title };
  }
  createDraft("letter", "Demand for return of security deposit", `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${SecurityDeposit.demandHtml(caseData, { name: ctx.activeParty || "" })}</div>`);
  saveCaseState();
  return { title: "Demand for return of security deposit" };
};

window.renderSecurityDeposit = function renderSecurityDeposit(wrap) {
  const SD = SecurityDeposit, e = esc, s = SD.read(caseData), d = SD.deadline(caseData), t = SD.totals(caseData), m = SD.money;
  const amt = c => (c ? (c / 100).toFixed(2) : "");
  const st = s.state || caseData.caseInfo?.jurisdiction || "";
  wrap.innerHTML = `
    <p class="field-hint">Moved out and didn't get your deposit back, or they kept some for damage? States give landlords a short deadline to return it or list what they kept, and normal wear and tear can't be charged.</p>
    <div class="sd-grid">
      <label>Landlord or company <input class="field-input" data-sd="landlord" value="${e(s.landlord || "")}"></label>
      <label>State <select class="field-input" data-sd="state"><option value="">Choose</option>${Object.keys(SD.STATES).map(k => `<option${k === st ? " selected" : ""}>${k}</option>`).join("")}<option value="OTHER"${st && !SD.STATES[st] ? " selected" : ""}>Other</option></select></label>
      <label>Deposit paid <input class="field-input" data-sd="amount" inputmode="decimal" value="${e(amt(s.amount))}"></label>
      <label>Returned to you <input class="field-input" data-sd="returned" inputmode="decimal" value="${e(amt(s.returned))}" placeholder="0"></label>
      <label>Moved out and returned keys <input type="date" class="field-input" data-sd="movedOutOn" value="${e(s.movedOutOn || "")}"></label>
      <label>Forwarding address sent <input type="date" class="field-input" data-sd="forwardingSentOn" value="${e(s.forwardingSentOn || "")}"></label>
      <label>Their list or check arrived <input type="date" class="field-input" data-sd="listReceivedOn" value="${e(s.listReceivedOn || "")}"></label>
      <label>Demand letter sent <input type="date" class="field-input" data-sd="demandSentOn" value="${e(s.demandSentOn || "")}"></label>
    </div>
    ${d.dueOn ? `<p class="sd-due ${t.late ? "is-late" : ""}">Landlord's deadline: <strong>${e(new Date(`${d.dueOn}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }))}</strong> (${d.days} days, ${e(d.rule.law)})${t.late ? " — missed" : ""}</p>` : ""}
    <h3 class="sd-h">What they kept it for</h3>
    <ul class="sd-list">${s.deductions.map(x => `<li><span class="sd-what">${e(x.what)}</span> <strong>${e(m(x.amount))}</strong>
      <select class="field-input" data-sd-kind="${e(x.id)}">${Object.entries(SD.KINDS).map(([k, l]) => `<option value="${k}"${k === x.kind ? " selected" : ""}>${e(l)}</option>`).join("")}</select>
      <label><input type="checkbox" data-sd-disputed="${e(x.id)}"${x.disputed ? " checked" : ""}${x.kind === "wear" ? " disabled" : ""}> I dispute this</label>
      <input class="field-input sd-cite" data-sd-cite="${e(x.id)}" value="${e(x.cite || "")}" placeholder="Exhibit 4, Pg 2">
      <button type="button" class="btn btn-small" data-sd-remove="${e(x.id)}" aria-label="Remove">×</button></li>`).join("") || `<li class="field-hint">No deductions entered. Add each line from their list.</li>`}</ul>
    <div class="sd-grid sd-add">
      <label class="sd-wide">Charge <input class="field-input" data-sd-new="what" placeholder="Carpet replacement"></label>
      <label>Amount <input class="field-input" data-sd-new="amount" inputmode="decimal"></label>
      <label>Kind <select class="field-input" data-sd-new="kind">${Object.entries(SD.KINDS).map(([k, l]) => `<option value="${k}">${e(l)}</option>`).join("")}</select></label>
      <button type="button" class="btn" data-sd-add>Add</button>
    </div>
    <div class="sd-total"><div><span>Kept from you</span><strong>${e(m(t.withheld))}</strong></div><div><span>You can ask for</span><strong>${e(m(t.claim))}</strong></div></div>
    <div class="sd-warn">${SD.warnings(caseData).map(x => `<p>${e(x)}</p>`).join("")}</div>
    <p class="field-hint">${(() => { const w = Walkthrough.pair(caseData); const ch = w.moveIn && w.moveOut ? Walkthrough.compare(w.moveIn, w.moveOut).filter(r => r.changed).length : null; return ch == null ? "Photos of the place when you moved in and out help with charges for damage." : `Your walkthroughs show ${ch} item${ch === 1 ? "" : "s"} with a problem at move-out that wasn't noted at move-in.`; })()} <button type="button" class="btn-link" data-sd-walk>Move-in and move-out walkthrough</button></p>
    <div class="sd-actions"><button type="button" class="btn" data-sd-damages>Add to Damages</button><button type="button" class="btn" data-sd-draft="claim">Draft the statement of claim</button><button type="button" class="btn btn-primary" data-sd-draft="demand">Draft the demand letter</button></div>
    <p class="field-hint">Deadlines and penalties vary by state and lease; check your state's law. Information, not legal advice.</p>`;
};

window.openSecurityDeposit = async function openSecurityDeposit() {
  const wrap = document.createElement("div");
  wrap.className = "security-deposit";
  const draw = () => renderSecurityDeposit(wrap);
  draw();
  const done = r => { if (r && r.error) return notify(r.error, "error"); saveCaseState(); draw(); };
  wrap.addEventListener("change", ev => {
    const t = ev.target;
    if (t.dataset.sd) done(SecurityDeposit.set(caseData, { [t.dataset.sd]: t.value }));
    else if (t.dataset.sdKind) done(SecurityDeposit.updateDeduction(caseData, t.dataset.sdKind, { kind: t.value }));
    else if (t.dataset.sdDisputed) done(SecurityDeposit.updateDeduction(caseData, t.dataset.sdDisputed, { disputed: t.checked }));
    else if (t.dataset.sdCite) done(SecurityDeposit.updateDeduction(caseData, t.dataset.sdCite, { cite: t.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.hasAttribute("data-sd-add")) {
      const v = k => wrap.querySelector(`[data-sd-new="${k}"]`).value;
      done(SecurityDeposit.addDeduction(caseData, { what: v("what"), amount: v("amount"), kind: v("kind") }));
    } else if (b.dataset.sdRemove) {
      SecurityDeposit.removeDeduction(caseData, b.dataset.sdRemove); done();
    } else if (b.hasAttribute("data-sd-walk")) { wrap.closest("dialog")?.close(); openWalkthrough();
    } else if (b.hasAttribute("data-sd-damages")) {
      const a = syncDepositDamages(); saveCaseState();
      notify(a ? `Damages now shows ${SecurityDeposit.money(a)} for the deposit.` : "Nothing owed back to add.", a ? "success" : "info");
    } else if (b.dataset.sdDraft) {
      const r = draftSecurityDeposit(b.dataset.sdDraft);
      if (r.error) return notify(r.error, "error");
      notify(`Drafted "${r.title}".`, "success");
    }
  });
  await openDialog({ title: "Security deposit", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
