// Ending the case (#503): the window with the ways to end the case, the dismissal draft, the settlement close-out
// checklist, and closing (or reopening) the case. The logic is in end-case.js.
const ecEsc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/** Today as YYYY-MM-DD in local time */
window.endCaseToday = function endCaseToday() {
  return new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

/** The court's rules to use: Georgia's for a Georgia case, the federal rule otherwise */
window.endCaseLaw = function endCaseLaw() {
  try { return Jurisdictions.forCase(caseData).id === "GA" ? "GA" : "US"; } catch { return "US"; }
};

/** Drafts the notice, stipulation or motion of dismissal as a captioned draft; returns the draft */
window.draftDismissal = function draftDismissal(opts = {}) {
  const kind = EndCase.KINDS[opts.kind] ? opts.kind : "notice";
  const ctx = getDocumentContext();
  const chrome = courtDocumentChrome();
  const title = EndCase.KINDS[kind].title;
  const body = EndCase.bodyHtml({ ...opts, kind, law: endCaseLaw(), filer: ctx.activeParty || ctx.activeRole || "Plaintiff", other: ctx.opposingParty || "Defendant" });
  const html = `<div data-template="dismissal" style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.6; padding: 20px;">
    ${chrome.courtHeader(ctx)}${chrome.caption(ctx, title)}${chrome.titleBlock(title)}${body}${chrome.signatureBlock(ctx)}</div>`;
  createDraft("dismissal", EndCase.KINDS[kind].label.replace(/ \(.*\)$/, ""), html);
  return caseData.drafts[0];
};

/** Ticks checklist items or sets the agreement's dates */
window.updateCaseCloseOut = function updateCaseCloseOut(fields) {
  const out = EndCase.update(caseData, fields, endCaseToday());
  saveCaseState();
  renderAll();
  return out;
};

/** Closes the case (and, when asked, archives it in My cases); returns how many calendar entries it set aside */
window.closeTheCase = async function closeTheCase({ date, outcome, notes, archive = false } = {}) {
  const out = EndCase.close(caseData, { date: date || endCaseToday(), outcome, notes });
  if (out.error) return out;
  saveCaseState();
  renderAll();
  if (archive) {
    try {
      const res = await fetch("/api/cases");
      const list = await res.json();
      if (res.ok && list.current != null) {
        const r = await fetch(`/api/cases/${Number(list.current)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ archived: true }) });
        out.archived = r.ok;
      }
    } catch { out.archived = false; }
  }
  return out;
};

/** Reopens a closed case */
window.reopenTheCase = function reopenTheCase() {
  const out = EndCase.reopen(caseData);
  if (!out.error) { saveCaseState(); renderAll(); }
  return out;
};

window.openEndCase = function openEndCase() {
  const wrap = document.createElement("div");
  wrap.className = "end-case";
  const draw = () => {
    const law = endCaseLaw();
    const rules = EndCase.rulesFor(law);
    const side = PartySide.ourSide(caseData.partyRole);
    const opts = EndCase.options(side, law);
    const c = EndCase.state(caseData);
    const list = EndCase.checklist(caseData);
    wrap.innerHTML = `
      ${c.closedOn ? `<p class="end-case-closed" role="status">This case was closed on ${ecEsc(c.closedOn)} (${ecEsc(EndCase.OUTCOMES[c.outcome] || "Other")}). ${c.setAside.length} hearing${c.setAside.length === 1 ? "" : "s"} and deadline${c.setAside.length === 1 ? "" : "s"} were set aside. <button type="button" class="btn btn-small ec-reopen">Reopen the case</button></p>` : ""}
      <section><h3>Ways to end the case</h3>
        <ul class="end-case-options">${opts.map(o => `<li class="${o.available ? "" : "muted"}"><strong>${ecEsc(o.label)}</strong>: ${ecEsc(o.text)}${o.why ? ` <em>${ecEsc(o.why)}</em>` : ""}</li>`).join("")}</ul>
        <p class="field-hint">${ecEsc(rules.prejudice)} ${ecEsc(rules.twice)} <a href="${ecEsc(rules.source)}" target="_blank" rel="noopener">Read ${ecEsc(rules.cite)}</a>.</p>
      </section>
      <section><h3>Draft the dismissal</h3>
        <div class="end-case-form">
          <label>Paper <select class="field-input" name="kind">${opts.filter(o => o.available).map(o => `<option value="${o.kind}">${ecEsc(o.label)}</option>`).join("")}</select></label>
          <fieldset class="end-case-radio"><legend>Prejudice</legend>
            <label><input type="radio" name="prejudice" value="without" checked> Without prejudice (the claims could be filed again)</label>
            <label><input type="radio" name="prejudice" value="with"> With prejudice (the claims end for good; usual in a settlement)</label></fieldset>
          <label>Only these claims (blank for the whole case), one per line <textarea class="field-input" name="claims" rows="2"></textarea></label>
          <label>Only the claims against these parties, one per line <textarea class="field-input" name="parties" rows="2"></textarea></label>
          <label class="end-case-check"><input type="checkbox" name="fees" value="own"> Each side pays its own costs and fees</label>
          <button type="button" class="btn btn-primary ec-draft">Draft it</button>
        </div>
      </section>
      <section><h3>Settlement close-out</h3>
        <div class="end-case-dates">
          <label>Payment due <input type="date" class="field-input" name="paymentDue" value="${ecEsc(c.paymentDue || "")}"></label>
          <label>Dismissal due <input type="date" class="field-input" name="dismissalDue" value="${ecEsc(c.dismissalDue || "")}"></label>
        </div>
        <ul class="end-case-checklist">${list.map(i => `<li><label><input type="checkbox" data-key="${i.key}"${i.done ? " checked" : ""}> ${ecEsc(i.label)}</label>${i.done ? ` <span class="muted">done ${ecEsc(i.done)}</span>` : i.due ? ` <span class="muted">due ${ecEsc(i.due)}</span>` : ""}${i.hint ? ` <span class="field-hint">${ecEsc(i.hint)}</span>` : ""}</li>`).join("")}</ul>
        <p class="field-hint">Dates you set here go on the calendar until you tick them.</p>
      </section>
      ${c.closedOn ? "" : `<section><h3>Close the case</h3>
        <div class="end-case-dates">
          <label>Ended on <input type="date" class="field-input" name="closedOn" value="${ecEsc(endCaseToday())}"></label>
          <label>How <select class="field-input" name="outcome">${Object.entries(EndCase.OUTCOMES).map(([k, t]) => `<option value="${k}">${ecEsc(t)}</option>`).join("")}</select></label>
        </div>
        <label class="end-case-check"><input type="checkbox" name="archive"> Also archive it in My cases (it stays searchable and can be restored)</label>
        <p class="field-hint">Closing sets aside the hearings and deadlines on or after that date. Reopening puts them back.</p>
        <button type="button" class="btn ec-close">Mark the case closed</button>
      </section>`}
      <p class="field-hint">The rules shown were entered from memory; read the rule before you file. This is information, not legal advice.</p>`;
  };
  const val = n => wrap.querySelector(`[name=${n}]`);
  wrap.addEventListener("change", ev => {
    const t = ev.target;
    if (t.matches("[data-key]")) { updateCaseCloseOut({ checked: { [t.dataset.key]: t.checked } }); draw(); }
    else if (t.name === "paymentDue" || t.name === "dismissalDue") { updateCaseCloseOut({ [t.name]: t.value }); draw(); }
  });
  wrap.addEventListener("click", async ev => {
    if (ev.target.closest(".ec-draft")) {
      draftDismissal({ kind: val("kind").value, prejudice: wrap.querySelector("[name=prejudice]:checked").value, claims: val("claims").value, parties: val("parties").value, fees: val("fees").checked ? "own" : "" });
      wrap.closest("dialog")?.close();
      notify("Drafted the dismissal. Read it, sign it, then file it.", "success");
    } else if (ev.target.closest(".ec-close")) {
      const out = await closeTheCase({ date: val("closedOn").value, outcome: val("outcome").value, archive: val("archive").checked });
      if (out.error) return notify(out.error, "error");
      notify(`Case closed. ${out.setAside} calendar entr${out.setAside === 1 ? "y" : "ies"} set aside.${out.archived ? " Archived in My cases." : ""}`, "success");
      draw();
    } else if (ev.target.closest(".ec-reopen")) {
      const out = reopenTheCase();
      if (out.error) return notify(out.error, "error");
      notify(`Case reopened. ${out.restored} calendar entr${out.restored === 1 ? "y" : "ies"} put back.`, "success");
      draw();
    }
  });
  draw();
  openDialog({ title: "End the case", content: withRuleSourceNote(wrap), actions: [{ label: "Close", value: "close" }] });
};
