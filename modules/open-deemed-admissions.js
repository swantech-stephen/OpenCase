// Function Module: openDeemedAdmissions, draftDeemedAdmissionsMotion. The logic is in deemed-admissions.js.

/** The motion to withdraw deemed admissions, with the answers as Exhibit A, as a draft; returns it */
window.draftDeemedAdmissionsMotion = function draftDeemedAdmissionsMotion() {
  const items = DeemedAdmissions.overdue(caseData);
  if (!items.length) return null;
  const ctx = getDocumentContext();
  const role = (caseData.partyRole || "PLAINTIFF") === "DEFENDANT" ? "Defendant" : "Plaintiff";
  const title = "MOTION TO WITHDRAW AND AMEND DEEMED ADMISSIONS";
  const body = DeemedAdmissions.motionHtml(caseData, items, { fmt: d => DiscoveryResponse.formatDate(d), role, we: ctx.activeParty || "" });
  const sign = `<p style="margin-top: 24pt;">Respectfully submitted,<br><br>____________________________________<br>${[].concat(docSignerLines(ctx) || []).join("<br>")}</p>`;
  createDraft("deemed-admissions", "Motion to withdraw deemed admissions",
    `<div data-template="deemed-admissions" style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; line-height: 2;">${docCaption(ctx, title)}<h2 style="text-align: center; font-size: 12pt;">${title}</h2>${body}${sign}${docCertificateOfService(ctx, title)}</div>`);
  return caseData.drafts[0];
};

window.openDeemedAdmissions = function openDeemedAdmissions() {
  const content = document.createElement("div");
  content.className = "deemed-admissions";
  const done = openDialog({ title: "Missed requests for admission", content, actions: [{ label: "Close", value: null }] });
  const fmt = d => DiscoveryResponse.formatDate(d);

  const render = () => {
    const items = DeemedAdmissions.overdue(caseData);
    const s = DeemedAdmissions.state(caseData);
    const r = DeemedAdmissions.rule(caseData);
    if (!items.length) {
      content.innerHTML = `<p>None of their requests for admission are past due without an answer. Answer each one before its date: an unanswered request is taken as admitted${r.deemed ? ` (${esc(r.deemed)})` : ""}.</p>`;
      return;
    }
    const todo = DeemedAdmissions.missing(caseData, items);
    content.innerHTML = `
      <p class="da-intro"><strong>${items.length} of their requests for admission ${items.length === 1 ? "was" : "were"} not answered in time</strong> and may be taken as admitted${r.deemed ? ` (${esc(r.deemed)})` : ""}. Act now: serve your answers and ask the court to let you withdraw the admissions${r.withdraw ? ` (${esc(r.withdraw)})` : ""}. The court asks two things: whether deciding the case on the real facts is helped, and whether the other side is harmed by the change. Whether to allow it is up to the court.</p>
      <ol class="da-items">${items.map(it => `<li data-da-index="${it.index}"><div class="da-request">${esc(it.text)} <span class="da-due">due ${esc(fmt(it.due))}</span></div>
        <label>Your answer <textarea data-da-answer rows="2" placeholder="Admitted. / Denied. / I can't admit or deny because …">${esc(s.answers[it.index] || "")}</textarea></label></li>`).join("")}</ol>
      <label>Why the answers were late <textarea data-da-reason rows="2">${esc(s.reason)}</textarea></label>
      <label>Why the case should be decided on the real facts <textarea data-da-merits rows="3" placeholder="Which admissions are untrue, and what in the record shows it">${esc(s.merits)}</textarea></label>
      <label>Why the other side isn't harmed <textarea data-da-prejudice rows="2" placeholder="e.g. discovery is open until March; no trial date is set">${esc(s.prejudice)}</textarea></label>
      ${todo.length ? `<ul class="da-todo">${todo.map(t => `<li>${esc(t)}</li>`).join("")}</ul>` : `<p class="da-ready">Ready to draft.</p>`}
      <div class="da-actions"><button type="button" class="btn" data-da-save>Save</button><button type="button" class="btn btn-primary" data-da-draft>Draft the motion</button></div>`;
  };
  const collect = () => {
    const answers = {};
    content.querySelectorAll("[data-da-index]").forEach(li => { answers[li.dataset.daIndex] = li.querySelector("[data-da-answer]").value; });
    const v = sel => content.querySelector(sel)?.value;
    DeemedAdmissions.save(caseData, { answers, reason: v("[data-da-reason]"), merits: v("[data-da-merits]"), prejudice: v("[data-da-prejudice]") });
    saveCaseState();
  };
  render();
  content.addEventListener("click", ev => {
    const btn = ev.target.closest("button");
    if (!btn) return;
    if (btn.matches("[data-da-save]")) { collect(); render(); notify?.("Saved."); }
    else if (btn.matches("[data-da-draft]")) { collect(); draftDeemedAdmissionsMotion(); renderAll?.(); notify?.("Motion with your answers added to your drafts."); render(); }
  });
  return done;
};
