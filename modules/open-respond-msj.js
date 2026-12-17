// Function Module: Respond to their motion for summary judgment, fact by fact (#745). Motions → Respond to their summary
// judgment: paste their statement of undisputed facts, answer each (admit, deny with a record cite, admit in part,
// not material), use suggested support from the chronology, add our own facts, and draft the response.
window.rmEsc = function rmEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };
window.rmOpts = function rmOpts() {
  const ctx = getDocumentContext(), party = ctx.activeRole || "Plaintiff";
  return { law: String((caseData.caseInfo && caseData.caseInfo.jurisdiction) || "US"), party, other: /defendant/i.test(party) ? "Plaintiff" : "Defendant" };
};

window.draftMsjResponse = function draftMsjResponse(which = "response") {
  const R = RespondMSJ, o = rmOpts(), ctx = getDocumentContext(), chrome = courtDocumentChrome();
  if (which === "additional" && !R.state(caseData).additional.length) return { error: "Add your additional facts first." };
  if (which !== "additional" && !R.state(caseData).facts.length) return { error: "Paste their statement of undisputed facts first." };
  const title = which === "additional" ? "Statement of Additional Material Facts" : "Response to Statement of Undisputed Material Facts";
  const heading = title.toUpperCase(), body = which === "additional" ? R.additionalHtml(caseData, o) : R.responseHtml(caseData, o);
  const wrap = b => `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 2; padding: 20px;">${b}</div>`;
  const draft = createDraft("motion", title, wrap(`${chrome.courtHeader(ctx)}${chrome.caption(ctx, heading)}${chrome.titleBlock(heading)}${body}${chrome.signatureBlock(ctx)}${chrome.certificateOfService(ctx, heading)}`));
  saveCaseState();
  return { title, id: draft && draft.id };
};

window.renderRespondMsj = function renderRespondMsj(wrap) {
  const R = RespondMSJ, e = rmEsc, o = rmOpts(), st = R.state(caseData), rv = new Map(R.review(caseData).map(r => [r.id, r])), c = R.counts(caseData);
  const sj = SjDiscovery.state(caseData), due = SjDiscovery.responseDue(caseData, { law: o.law });
  const opt = (v, cur) => `<option value="${e(v)}"${v === cur ? " selected" : ""}>${e(R.ANSWERS[v])}</option>`;
  wrap.innerHTML = `
    <p class="field-hint">Answer each of their numbered facts: admit it, or deny it with a cite to the record. A fact you don't answer properly may be treated as admitted.</p>
    <div class="rm-dates">
      <label>Their motion served <input type="date" class="field-input" data-rm-date="motionServedOn" value="${e(sj.motionServedOn)}"></label>
      <label>Response due <input type="date" class="field-input" data-rm-date="responseDue" value="${e(sj.responseDue)}" placeholder="${e(due)}"></label>
      ${due && !sj.responseDue ? `<span class="field-hint">Due ${e(due)} by the default rule.</span>` : ""}
    </div>
    <details class="rm-paste"${st.facts.length ? "" : " open"}><summary>Paste their statement of undisputed facts</summary>
      <textarea class="field-input" rows="6" data-rm-paste placeholder="1. Plaintiff signed the lease on March 1.&#10;2. ..."></textarea>
      <button type="button" class="btn btn-small" data-rm-import>Add these facts</button>
    </details>
    ${c.total ? `<p class="rm-sum">${c.total} facts · ${c.admit + c.immaterial} admitted · ${c.deny + c.partial} disputed · ${c.open} open${c.needsWork ? ` · ${c.needsWork} need work` : ""}</p>` : ""}
    ${st.facts.map(f => { const r = rv.get(f.id), sug = f.answer === "admit" ? [] : R.suggestSupport(caseData, f.id, { limit: 3 }).map((s, i) => ({ ...s, i })).filter(s => !s.cites || s.cites.split(";").some(x => !f.cites.includes(x.trim()))); return `
      <div class="rm-fact rm-${e(r.status)}" data-rm="${e(f.id)}">
        <p class="rm-text"><strong>${f.no}.</strong> ${e(f.text)}</p>
        <div class="rm-fields">
          <label>Answer <select class="field-input" data-rm-f="answer">${Object.keys(R.ANSWERS).map(k => opt(k, f.answer)).join("")}</select></label>
          <label>Record cites <input class="field-input" data-rm-f="cites" value="${e(f.cites)}" placeholder="e.g. Exhibit 4, Pg 2; Smith Dep. 14:3-9"></label>
          <label class="rm-wide">What the record shows <textarea class="field-input" rows="2" data-rm-f="reason">${e(f.reason)}</textarea></label>
        </div>
        ${r.flags.length ? `<ul class="rm-flags">${r.flags.map(t => `<li>${e(t)}</li>`).join("")}</ul>` : ""}
        ${sug.length ? `<div class="rm-sug"><span class="field-hint">Possible support from your chronology:</span>${sug.map(s => `<div class="rm-sug-row"><span>${s.date ? `${e(s.date)}: ` : ""}${e(s.text)}${s.cites ? ` <em>(${e(s.cites)})</em>` : ""}</span>${s.cites ? `<button type="button" class="btn btn-small" data-rm-use="${s.i}">Use</button>` : ""}</div>`).join("")}</div>` : ""}
        <button type="button" class="btn btn-small btn-link" data-rm-remove>Remove</button>
      </div>`; }).join("")}
    <h4>Your additional facts</h4>
    <p class="field-hint">Facts they left out that show a genuine dispute, each with a cite.</p>
    ${st.additional.map((a, i) => `<div class="rm-add" data-rm-a="${e(a.id)}"><strong>${i + 1}.</strong><input class="field-input" data-rm-af="text" value="${e(a.text)}"><input class="field-input" data-rm-af="cites" value="${e(a.cites)}" placeholder="Record cite"><button type="button" class="btn btn-small btn-link" data-rm-aremove>Remove</button></div>`).join("")}
    <div class="rm-add rm-new"><input class="field-input" data-rm-new-text placeholder="Add a fact"><input class="field-input" data-rm-new-cites placeholder="Record cite"><button type="button" class="btn btn-small" data-rm-add>Add</button></div>
    <div class="rm-warn">${R.warnings(caseData, o).map(t => `<p>${e(t)}</p>`).join("")}</div>
    <div class="rm-actions">
      <button type="button" class="btn btn-primary" data-rm-draft="response"${c.total ? "" : " disabled"}>Draft the response</button>
      <button type="button" class="btn btn-small" data-rm-draft="additional"${st.additional.length ? "" : " disabled"}>Draft the additional facts</button>
      <button type="button" class="btn btn-small" data-rm-more>Need more discovery first</button>
    </div>`;
};

window.openRespondMsj = async function openRespondMsj() {
  const wrap = document.createElement("div");
  wrap.className = "respond-msj";
  const draw = () => renderRespondMsj(wrap);
  draw();
  wrap.addEventListener("change", ev => {
    const t = ev.target;
    if (t.dataset.rmDate) { SjDiscovery.set(caseData, { [t.dataset.rmDate]: t.value }); saveCaseState(); return draw(); }
    const row = t.closest("[data-rm]"), arow = t.closest("[data-rm-a]");
    if (row && t.dataset.rmF) { RespondMSJ.setFact(caseData, row.dataset.rm, { [t.dataset.rmF]: t.value }); saveCaseState(); return draw(); }
    if (arow && t.dataset.rmAf) { RespondMSJ.setAdditional(caseData, arow.dataset.rmA, { [t.dataset.rmAf]: t.value }); saveCaseState(); return draw(); }
  });
  wrap.addEventListener("click", ev => {
    const btn = ev.target.closest("button");
    if (!btn) return;
    const row = btn.closest("[data-rm]"), arow = btn.closest("[data-rm-a]");
    if (btn.hasAttribute("data-rm-import")) {
      const r = RespondMSJ.importFacts(caseData, wrap.querySelector("[data-rm-paste]").value);
      if (r.error) return notify(r.error, "error");
      saveCaseState(); notify(`Added ${r.added} fact${r.added === 1 ? "" : "s"}.`, "success");
    } else if (btn.dataset.rmUse != null && row) {
      const f = RespondMSJ.state(caseData).facts.find(x => x.id === row.dataset.rm), s = RespondMSJ.suggestSupport(caseData, row.dataset.rm, { limit: 3 })[Number(btn.dataset.rmUse)];
      if (!f || !s) return;
      const cites = [...new Set([...f.cites.split(";").map(x => x.trim()).filter(Boolean), ...s.cites.split(";").map(x => x.trim()).filter(Boolean)])].join("; ");
      RespondMSJ.setFact(caseData, f.id, { cites, reason: f.reason || s.text, answer: f.answer || "deny" });
      saveCaseState();
    } else if (btn.hasAttribute("data-rm-remove") && row) { RespondMSJ.removeFact(caseData, row.dataset.rm); saveCaseState(); }
    else if (btn.hasAttribute("data-rm-aremove") && arow) { RespondMSJ.removeAdditional(caseData, arow.dataset.rmA); saveCaseState(); }
    else if (btn.hasAttribute("data-rm-add")) {
      const r = RespondMSJ.addAdditional(caseData, { text: wrap.querySelector("[data-rm-new-text]").value, cites: wrap.querySelector("[data-rm-new-cites]").value });
      if (r.error) return notify(r.error, "error");
      saveCaseState();
    } else if (btn.dataset.rmDraft) {
      const r = draftMsjResponse(btn.dataset.rmDraft);
      if (r.error) return notify(r.error, "error");
      notify(`Drafted "${r.title}". Review it before filing; file your evidence with it.`, "success");
      return;
    } else if (btn.hasAttribute("data-rm-more")) { wrap.closest("dialog")?.close(); openSjDiscovery(); return; }
    else return;
    draw();
  });
  await openDialog({ title: "Respond to their summary judgment", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
