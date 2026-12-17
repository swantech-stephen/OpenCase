// Function Module: Satisfaction of judgment (#767). After winning or losing → Judgment paid: clear the record:
// what's paid, the satisfaction, each recorded lien or writ to cancel, and the satisfaction or the request for one.
// Logic in satisfaction.js; the balance comes from Collect a judgment.
window.satEsc = function satEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the satisfaction ("full" or "partial") or the request letter ("demand"); returns { title } or { error } */
window.draftSatisfaction = function draftSatisfaction(which = "full") {
  const st = Satisfaction.standing(caseData);
  if (!st.judgment) return { error: "Enter the judgment amount in Collect a judgment first." };
  const ctx = getDocumentContext(), chrome = courtDocumentChrome();
  const wrap = b => `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 2; padding: 20px;">${b}</div>`;
  let title, html, type;
  if (which === "demand") {
    title = "Request for satisfaction of judgment"; type = "letter";
    html = wrap(Satisfaction.demandHtml(caseData, { sender: ctx.activeParty || "", caseName: `${ctx.plaintiff || ""} v. ${ctx.defendant || ""}` }));
  } else {
    const partial = which === "partial", heading = partial ? "PARTIAL SATISFACTION OF JUDGMENT" : "SATISFACTION OF JUDGMENT";
    const creditor = Satisfaction.state(caseData).side === "creditor" ? (ctx.activeRole || "Plaintiff") : (ctx.opposingRole || "Plaintiff");
    title = partial ? "Partial Satisfaction of Judgment" : "Satisfaction of Judgment"; type = "satisfaction";
    html = wrap(`${chrome.courtHeader(ctx)}${chrome.caption(ctx, heading)}${chrome.titleBlock(heading)}${Satisfaction.satisfactionHtml(caseData, { creditor, partial })}`);
  }
  createDraft(type, title, html);
  saveCaseState();
  return { title };
};

window.renderSatisfaction = function renderSatisfaction(wrap) {
  const S = Satisfaction, e = satEsc, s = S.state(caseData), st = S.standing(caseData), money = JudgmentCollection.money, list = S.checklist(caseData);
  const date = (k, label, v) => `<label>${e(label)} <input type="date" class="field-input" data-sat="${k}" value="${e(v || "")}"></label>`;
  wrap.innerHTML = `
    <p class="field-hint">When a money judgment is paid, the court record and every place it was recorded should say so. The person who was paid files a satisfaction; the person who paid can ask for one in writing.</p>
    <div class="sat-grid">
      <label>Which side are you on? <select class="field-input" data-sat="side">${Object.entries(S.SIDES).map(([k, l]) => `<option value="${k}"${s.side === k ? " selected" : ""}>${e(l)}</option>`).join("")}</select></label>
      <label>Agreed payoff, if less than the balance <input class="field-input" data-sat="payoff" inputmode="decimal" value="${s.payoff ? e((s.payoff / 100).toFixed(2)) : ""}" placeholder="$0.00"></label>
      ${date("paidOn", "Paid on", s.paidOn)}
      ${s.side === "debtor" ? date("demandOn", "Asked them to file it", s.demandOn) : ""}
      ${date("filedOn", "Satisfaction filed", s.filedOn)}
    </div>
    <p class="sat-standing">${st.judgment ? `Judgment ${money(st.judgment)} · paid ${money(st.paid)} · ${st.paidInFull ? "<strong>paid</strong>" : `balance ${money(st.balance)}`}` : "No judgment amount yet. Enter it in Collect a judgment."}</p>
    <h3 class="sat-h">Clear the record (${list.done} of ${list.total})</h3>
    <ul class="sat-check">${list.items.map(i => `<li class="${i.done ? "is-done" : ""}">${i.done ? "✓" : "○"} ${e(i.text)}</li>`).join("")}</ul>
    <h3 class="sat-h">Where it was recorded</h3>
    <ul class="sat-records">${s.records.map(r => `<li class="sat-record" data-id="${e(r.id)}">
      <span>${e(S.RECORD_KINDS[r.kind])}: ${e(r.where)}${r.recordedOn ? ` (recorded ${e(r.recordedOn)})` : ""}</span>
      <label>Cancelled <input type="date" class="field-input" data-rec="cancelledOn" value="${e(r.cancelledOn || "")}"></label>
      <button type="button" class="btn btn-sm btn-ghost" data-rec-remove aria-label="Remove ${e(r.where)}">Remove</button></li>`).join("") || `<li class="muted">None listed.</li>`}</ul>
    <div class="sat-add">
      <select class="field-input" data-new="kind" aria-label="Kind of record">${Object.entries(S.RECORD_KINDS).map(([k, l]) => `<option value="${k}">${e(l)}</option>`).join("")}</select>
      <input class="field-input" data-new="where" placeholder="County, court or docket" aria-label="Where it was recorded">
      <button type="button" class="btn btn-sm" data-rec-add>Add</button>
    </div>
    <div class="sat-warn">${S.warnings(caseData, { law: (getDocumentContext().jurisdiction || {}).id || "US" }).map(t => `<p>${e(t)}</p>`).join("")}</div>
    <div class="sat-actions">
      ${s.side === "creditor" ? `<button type="button" class="btn btn-primary" data-sat-draft="full">Draft the satisfaction</button>${st.partial ? `<button type="button" class="btn" data-sat-draft="partial">Draft a partial satisfaction</button>` : ""}`
        : `<button type="button" class="btn btn-primary" data-sat-draft="demand">Draft the request letter</button><button type="button" class="btn" data-sat-draft="full">Draft a satisfaction for them to sign</button>`}
    </div>`;
};

window.openSatisfaction = async function openSatisfaction() {
  const wrap = document.createElement("div");
  wrap.className = "satisfaction";
  const draw = () => renderSatisfaction(wrap);
  draw();
  wrap.addEventListener("change", ev => {
    const t = ev.target;
    if (t.dataset.sat) {
      const r = Satisfaction.set(caseData, { [t.dataset.sat]: t.value });
      if (r.error) return notify(r.error, "error");
    } else if (t.dataset.rec) {
      const r = Satisfaction.editRecord(caseData, t.closest(".sat-record").dataset.id, { [t.dataset.rec]: t.value });
      if (r.error) return notify(r.error, "error");
    } else return;
    saveCaseState(); draw();
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.hasAttribute("data-rec-add")) {
      const r = Satisfaction.addRecord(caseData, { kind: wrap.querySelector('[data-new="kind"]').value, where: wrap.querySelector('[data-new="where"]').value });
      if (r.error) return notify(r.error, "error");
    } else if (b.hasAttribute("data-rec-remove")) Satisfaction.removeRecord(caseData, b.closest(".sat-record").dataset.id);
    else if (b.dataset.satDraft) {
      const r = draftSatisfaction(b.dataset.satDraft);
      if (r.error) return notify(r.error, "error");
      notify(`Drafted "${r.title}".`, "success");
      return;
    } else return;
    saveCaseState(); draw();
  });
  await openDialog({ title: "Judgment paid: clear the record", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
