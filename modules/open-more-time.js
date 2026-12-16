// Function Module: openMoreTime, draftMoreTimeMotion, draftMoreTimeLetter
// Ask for more time: an extension of a deadline or a continuance of a hearing. The logic is in more-time.js.

const moreTimeStyle = "font-family: 'Times New Roman', Times, serif; font-size: 12pt; line-height: 2;";

/** The motion and the proposed order, as two drafts; returns the motion draft */
window.draftMoreTimeMotion = function draftMoreTimeMotion(id) {
  const r = MoreTime.list(caseData).find(x => x.id === id);
  if (!r) return null;
  const ctx = getDocumentContext();
  const fmt = d => DiscoveryResponse.formatDate(d);
  const title = MoreTime.title(r);
  const role = (caseData.partyRole || "PLAINTIFF") === "DEFENDANT" ? "Defendant" : "Plaintiff";
  const sign = `<p style="margin-top: 24pt;">Respectfully submitted,<br><br>____________________________________<br>${[].concat(docSignerLines(ctx) || []).join("<br>")}</p>`;
  const order = `<div data-template="proposed-order" style="${moreTimeStyle}">${docCaption(ctx, "[PROPOSED] ORDER")}<h2 style="text-align: center; font-size: 12pt;">[PROPOSED] ORDER</h2>${MoreTime.orderHtml(caseData, r, { fmt })}</div>`;
  createDraft("proposed-order", `Proposed order: ${title}`, order);
  const motion = `<div data-template="more-time" style="${moreTimeStyle}">${docCaption(ctx, title.toUpperCase())}<h2 style="text-align: center; font-size: 12pt;">${esc(title.toUpperCase())}</h2>${MoreTime.motionHtml(caseData, r, { fmt, we: ctx.activeParty || "", role })}${sign}${docCertificateOfService(ctx, title)}</div>`;
  createDraft("more-time", title, motion);
  return caseData.drafts[0];
};

/** The letter asking the other side whether they agree; marks the request as asked */
window.draftMoreTimeLetter = function draftMoreTimeLetter(id) {
  const r = MoreTime.list(caseData).find(x => x.id === id);
  if (!r) return null;
  const ctx = getDocumentContext();
  createDraft("more-time-letter", `Asking them to agree: ${MoreTime.title(r)}`, MoreTime.consentLetterHtml(caseData, r, { fmt: d => DiscoveryResponse.formatDate(d), we: ctx.activeParty || "" }));
  if (r.consent === "not-asked") r.consent = "asked";
  saveCaseState?.();
  return caseData.drafts[0];
};

window.openMoreTime = function openMoreTime(preselectKey = "") {
  const content = document.createElement("div");
  content.className = "more-time";
  const done = openDialog({ title: "Ask for more time", content, actions: [{ label: "Close", value: null }] });
  const fmt = d => DiscoveryResponse.formatDate(d);
  let error = "", targetKey = preselectKey;

  const render = () => {
    const today = DiscoveryResponse.todayIso();
    const targets = MoreTime.targets(caseData, { now: today });
    if (!targets.some(t => t.key === targetKey)) targetKey = targets[0] ? targets[0].key : "";
    const rows = MoreTime.list(caseData);
    const cite = MoreTime.rule(caseData);
    content.innerHTML = `
      <p class="mt-intro">Need more time for a deadline, or need a hearing moved? Ask the other side first whether they agree; then ask the court. Ask <strong>before</strong> the date passes: after it, the rule asks for a reason the delay couldn't be helped. ${cite ? `The rule is ${esc(cite)}.` : "Look up your court's rule on extending time."} Whether to grant it is up to the court.</p>
      ${rows.length ? `<ul class="mt-list">${rows.map(r => `<li data-mt-id="${esc(r.id)}" class="${MoreTime.late(r, { now: today }) && r.status === "Draft" ? "mt-late" : ""}">
        <div><strong>${esc(r.target.label)}</strong> <span class="mt-dates">${esc(fmt(r.target.due))}${r.newDate ? ` → ${esc(fmt(r.newDate))}` : ""}${r.grantedTo ? ` · granted to ${esc(fmt(r.grantedTo))}` : ""}</span></div>
        <div class="mt-reason">${esc(r.reason)}</div>
        <div class="mt-row-actions">
          <label>They <select data-mt-consent aria-label="Do they agree">${MoreTime.CONSENT.map(c => `<option value="${c.id}"${c.id === r.consent ? " selected" : ""}>${esc(c.label)}</option>`).join("")}</select></label>
          <label>Status <select data-mt-status aria-label="Status">${MoreTime.STATUSES.map(s => `<option${s === r.status ? " selected" : ""}>${esc(s)}</option>`).join("")}</select></label>
          <button type="button" class="btn btn-small" data-mt-letter>Ask them to agree</button>
          <button type="button" class="btn btn-small" data-mt-draft>Draft the motion</button>
          <button type="button" class="btn btn-small" data-mt-remove>Remove</button>
        </div>
        ${r.status === "Granted" && !r.grantedTo ? `<div class="mt-grant"><label>Granted to <input type="date" data-mt-granted value="${esc(r.newDate)}"></label> <button type="button" class="btn btn-small btn-primary" data-mt-apply>Move the date</button></div>` : ""}
      </li>`).join("")}</ul>` : ""}
      ${targets.length ? `<fieldset class="mt-form"><legend>New request</legend>
        <label>Which date <select data-mt-target>${targets.map(t => `<option value="${esc(t.key)}"${t.key === targetKey ? " selected" : ""}>${esc(t.label)}: ${esc(fmt(t.due))}${t.due < today ? " (passed)" : ""}</option>`).join("")}</select></label>
        <label>New date you ask for <input type="date" data-mt-new></label>
        <label>Why you need it <textarea data-mt-reason rows="3" placeholder="The facts: what happened, why the time wasn't enough, what you've done so far"></textarea></label>
        ${error ? `<p class="notice-error" role="alert">${esc(error)}</p>` : ""}
        <button type="button" class="btn btn-primary" data-mt-add>Add request</button>
      </fieldset>` : `<p class="field-hint">No open deadlines or hearings on record. Add them on the court calendar or the deadlines page first.</p>`}`;
  };
  render();

  content.addEventListener("change", ev => {
    const li = ev.target.closest("[data-mt-id]");
    if (ev.target.matches("[data-mt-target]")) { targetKey = ev.target.value; return; }
    if (!li) return;
    const id = li.dataset.mtId;
    if (ev.target.matches("[data-mt-status]")) MoreTime.update(caseData, id, { status: ev.target.value });
    else if (ev.target.matches("[data-mt-consent]")) MoreTime.update(caseData, id, { consent: ev.target.value });
    else return;
    saveCaseState(); render();
  });
  content.addEventListener("click", ev => {
    const btn = ev.target.closest("button");
    if (!btn) return;
    if (btn.matches("[data-mt-add]")) {
      const target = MoreTime.targets(caseData, { now: DiscoveryResponse.todayIso() }).find(t => t.key === content.querySelector("[data-mt-target]").value);
      const res = MoreTime.add(caseData, { target, newDate: content.querySelector("[data-mt-new]").value, reason: content.querySelector("[data-mt-reason]").value });
      error = res.error || "";
      if (!res.error) { saveCaseState(); notify?.("Request added. Ask the other side whether they agree, then draft the motion."); }
      render(); return;
    }
    const li = btn.closest("[data-mt-id]");
    if (!li) return;
    const id = li.dataset.mtId;
    if (btn.matches("[data-mt-draft]")) { draftMoreTimeMotion(id); saveCaseState(); renderAll?.(); notify?.("Motion and proposed order added to your drafts."); }
    else if (btn.matches("[data-mt-letter]")) { draftMoreTimeLetter(id); renderAll?.(); notify?.("Letter added to your drafts."); render(); }
    else if (btn.matches("[data-mt-remove]")) { MoreTime.remove(caseData, id); saveCaseState(); render(); }
    else if (btn.matches("[data-mt-apply]")) {
      const r = MoreTime.list(caseData).find(x => x.id === id);
      const n = MoreTime.applyGrant(caseData, r, li.querySelector("[data-mt-granted]").value);
      saveCaseState(); renderAll?.();
      notify?.(n ? "Date moved in the case." : "Saved. Move the date by hand where it's kept.");
      render();
    }
  });
  return done;
};
