// Pretrial order window (#477): what's ready and what's missing for the pretrial order, links to finish each part,
// and the draft. The logic is in pretrial-order.js.
const poEsc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/** Drafts the pretrial order from the case; returns the draft */
window.draftPretrialOrder = function draftPretrialOrder() {
  const ctx = getDocumentContext();
  const chrome = courtDocumentChrome();
  const title = "PRETRIAL ORDER";
  const theirs = ctx.opposingParty || ctx.opposingRole || "Defendant";
  const html = `<div data-template="pretrial-order" style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.6; padding: 20px;">
    ${chrome.courtHeader(ctx)}${chrome.caption(ctx, title)}${chrome.titleBlock(title)}
    ${PretrialOrder.bodyHtml(caseData)}
    ${chrome.signatureBlock(ctx)}
    <p style="margin-top: 24pt;">______________________________<br>${poEsc(theirs)}<br>Date: ________________</p>
    <p style="margin-top: 24pt;">SO ORDERED this ____ day of ______________, 20___.</p>
    <p>______________________________<br>Judge</p>
  </div>`;
  createDraft("pretrial-order", "Pretrial Order", html);
  saveCaseState(); renderAll();
  return caseData.drafts[0];
};

window.openPretrialOrder = function openPretrialOrder() {
  const wrap = document.createElement("div");
  wrap.className = "pto";
  const FIX = { Defenses: ["Read the answer", () => window.readTheAnswer && readTheAnswer()],
    "Stipulated facts": ["Stipulations", () => openStipulations()], "Contested issues of fact": ["Case board", () => openCaseBoard()],
    Witnesses: ["People", () => openPeople()], Exhibits: ["Trial exhibits", () => openTrialExhibits()], "Length of trial": ["People", () => openPeople()] };
  const draw = () => {
    const secs = PretrialOrder.sections(caseData);
    const due = PretrialOrder.deadline(caseData);
    const done = secs.filter(s => s.ready).length;
    wrap.innerHTML = `
      <p class="field-hint">Many courts want a pretrial order (or pretrial statement) before trial, usually agreed with the other side. This builds one from the case: each part below is filled from what you already have, and anything missing is marked in the draft for you to finish. Check your court's rules and the judge's standing order for the parts it requires.</p>
      ${due ? `<p class="pto-due">On the calendar: <strong>${poEsc(due.title)}</strong>, ${poEsc(ClerkDates.formatDate(due.date))}</p>` : ""}
      <p class="pto-progress">${done} of ${secs.length} parts ready</p>
      <ul class="pto-list">${secs.map(s => `<li class="${s.ready ? "is-ready" : "is-missing"}">
        <span class="pto-mark" aria-hidden="true">${s.ready ? "✓" : "•"}</span>
        <span class="pto-title">${poEsc(s.title)}</span>
        ${s.ready ? "" : `<span class="pto-what">${poEsc(s.missing)}</span>${FIX[s.title] ? `<button type="button" class="btn btn-sm" data-fix="${poEsc(s.title)}">${poEsc(FIX[s.title][0])}</button>` : ""}`}
      </li>`).join("")}</ul>
      <div class="pto-actions"><button type="button" class="btn btn-sm btn-primary" data-draft>Draft pretrial order</button></div>`;
  };
  wrap.addEventListener("click", ev => {
    const fix = ev.target.closest("[data-fix]");
    if (fix && FIX[fix.dataset.fix]) { wrap.closest("dialog")?.close("fix"); return FIX[fix.dataset.fix][1](); }
    if (ev.target.closest("[data-draft]")) { draftPretrialOrder(); notify("Pretrial order saved to Drafts. Finish the highlighted parts before you send it.", "success"); }
  });
  draw();
  openDialog({ title: "Pretrial order", content: wrap, actions: [{ label: "Close", value: "close" }] });
};
