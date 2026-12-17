// Function Module: Challenge their expert (#728). Pick one of their experts from Experts, mark each factor courts weigh
// as weak or fine with a note and a record cite, choose exclude or limit (and which opinions), enter the deadline from
// the scheduling order, then draft the motion and a proposed order.
window.ecEsc = function ecEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };
window.ecOpts = function ecOpts() {
  const ctx = getDocumentContext();
  return { law: String((caseData.caseInfo && caseData.caseInfo.jurisdiction) || "US"), party: ctx.activeRole || "Plaintiff", name: ctx.activeParty || "[Name]" };
};
window.ecCurrent = null;

window.draftExpertChallenge = function draftExpertChallenge(id) {
  const E = ExpertChallenge, s = E.summary(caseData, id);
  if (!s) return null;
  const ctx = getDocumentContext(), chrome = courtDocumentChrome(), o = ecOpts(), c = E.find(caseData, id);
  const wrap = b => `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 2; padding: 20px;">${b}</div>`;
  const title = `Motion to ${c.relief === "limit" ? "limit" : "exclude"} the testimony of ${s.name}`;
  const heading = title.toUpperCase();
  const draft = createDraft("motion", title, wrap(`${chrome.courtHeader(ctx)}${chrome.caption(ctx, heading)}${chrome.titleBlock(heading)}${E.motionHtml(caseData, id, o)}${chrome.signatureBlock(ctx)}${chrome.certificateOfService(ctx, heading)}`));
  createDraft("motion", `Proposed order on ${title.toLowerCase()}`, wrap(`${chrome.courtHeader(ctx)}${chrome.caption(ctx, "ORDER")}${chrome.titleBlock("ORDER")}${E.orderHtml(caseData, id, o)}`));
  saveCaseState();
  return { title, id: draft && draft.id };
};

window.renderExpertChallenge = function renderExpertChallenge(wrap) {
  const E = ExpertChallenge, e = ecEsc, o = ecOpts(), all = E.state(caseData), theirs = E.theirExperts(caseData);
  if (!all.some(c => c.id === ecCurrent)) ecCurrent = all.length ? all[all.length - 1].id : null;
  const c = ecCurrent ? E.find(caseData, ecCurrent) : null;
  const x = c && Experts.list(caseData).find(z => z.id === c.expertId);
  const tabs = all.length > 1 ? `<div class="ec-tabs">${all.map(z => `<button type="button" class="btn btn-small${z.id === ecCurrent ? " btn-primary" : ""}" data-ec-pick="${e(z.id)}">${e(E.summary(caseData, z.id).name)}</button>`).join("")}</div>` : "";
  const start = theirs.length
    ? `<div class="ec-add"><select class="field-input" data-ec-new>${theirs.map(z => `<option value="${e(z.id)}">${e(Experts.nameOf(caseData, z))}${z.field ? ` (${e(z.field)})` : ""}</option>`).join("")}</select><button type="button" class="btn btn-small" data-ec-add>Challenge this expert</button></div>`
    : `<p class="field-hint">Add their expert in Experts first (side: theirs), with the report and the opinions.</p><button type="button" class="btn btn-small" data-ec-experts>Open Experts</button>`;
  let body = "";
  if (c) {
    const s = E.summary(caseData, c.id);
    body = `
      <div class="ec-head"><strong>${e(s.name)}</strong>${s.field ? ` <span class="field-hint">${e(s.field)}</span>` : ""} <span class="ec-score">${s.weak.length} weak of ${s.looked} looked at</span></div>
      <div class="ec-fields">
        <label>Ask the court to <select class="field-input" data-ec="relief">${Object.entries(E.RELIEF).map(([k, t]) => `<option value="${k}"${c.relief === k ? " selected" : ""}>${e(t)}</option>`).join("")}</select></label>
        <label>Deadline <input type="date" class="field-input" data-ec="deadline" value="${e(c.deadline)}"></label>
        <label>Where the deadline comes from <input class="field-input" data-ec="deadlineSource" value="${e(c.deadlineSource)}" placeholder="e.g. Scheduling order ¶ 6"></label>
        <label>Filed on <input type="date" class="field-input" data-ec="filedOn" value="${e(c.filedOn)}"></label>
        <label>Hearing <input type="date" class="field-input" data-ec="hearingOn" value="${e(c.hearingOn)}"></label>
        <label>Ruling <select class="field-input" data-ec="outcome">${Object.entries(E.OUTCOMES).map(([k, t]) => `<option value="${k}"${c.outcome === k ? " selected" : ""}>${e(t)}</option>`).join("")}</select></label>
      </div>
      ${c.relief === "limit" && x && (x.opinions || []).length ? `<h4>Opinions to challenge</h4><div class="ec-ops">${x.opinions.map(op => `<label><input type="checkbox" data-ec-op="${e(op.id)}"${c.opinionIds.includes(op.id) ? " checked" : ""}> ${e(op.text)}</label>`).join("")}</div>` : ""}
      ${x && (x.reliedOn || []).length ? `<p class="field-hint">They relied on: ${x.reliedOn.map(e).join("; ")}</p>` : ""}
      <h4>What the court weighs</h4>
      ${E.FACTORS.map(f => { const v = c.factors[f.id] || {}; return `<div class="ec-factor${v.answer === "weak" ? " is-weak" : ""}" data-ec-factor="${f.id}">
        <div class="ec-factor-top"><span><strong>${e(f.title)}</strong><span class="field-hint">${e(f.ask)}</span></span>
          <select class="field-input" data-ec-f="answer">${Object.entries(E.ANSWERS).map(([k, t]) => `<option value="${k}"${(v.answer || "") === k ? " selected" : ""}>${e(t)}</option>`).join("")}</select></div>
        ${v.answer === "weak" ? `<textarea class="field-input" data-ec-f="note" placeholder="What's wrong, in plain words">${e(v.note || "")}</textarea>
        <input class="field-input" data-ec-f="cite" value="${e(v.cite || "")}" placeholder="Record cite, e.g. Report p. 4; Dep. 45:3-12">` : ""}
      </div>`; }).join("")}
      <div class="ec-warn">${E.warnings(caseData, c.id, o).map(t => `<p>${e(t)}</p>`).join("")}</div>
      <div class="ec-actions"><button type="button" class="btn btn-primary" data-ec-draft>Draft the motion and order</button><button type="button" class="btn btn-small" data-ec-remove>Remove</button></div>`;
  }
  wrap.innerHTML = `<p class="field-hint">An expert's opinion comes in only if the expert is qualified and the opinion rests on enough facts, a reliable method, and a reliable use of it here (${e(E.rule(o.law))}). You can ask the court to keep it out, or limit it.</p>${tabs}${body}${start}`;
};

window.openExpertChallenge = async function openExpertChallenge(expertId) {
  const wrap = document.createElement("div");
  wrap.className = "expert-challenge";
  if (expertId) { const hit = ExpertChallenge.state(caseData).find(c => c.expertId === expertId); ecCurrent = hit ? hit.id : (ExpertChallenge.add(caseData, { expertId }).challenge || {}).id || ecCurrent; }
  const draw = () => renderExpertChallenge(wrap);
  draw();
  wrap.addEventListener("change", ev => {
    const t = ev.target, card = t.closest("[data-ec-factor]");
    if (!ecCurrent) return;
    if (card && t.dataset.ecF) ExpertChallenge.edit(caseData, ecCurrent, { factors: { [card.dataset.ecFactor]: { [t.dataset.ecF]: t.value } } });
    else if (t.dataset.ecOp) { const c = ExpertChallenge.find(caseData, ecCurrent); ExpertChallenge.edit(caseData, ecCurrent, { opinionIds: t.checked ? [...c.opinionIds, t.dataset.ecOp] : c.opinionIds.filter(z => z !== t.dataset.ecOp) }); }
    else if (t.dataset.ec) ExpertChallenge.edit(caseData, ecCurrent, { [t.dataset.ec]: t.value });
    else return;
    saveCaseState();
    draw();
  });
  wrap.addEventListener("click", ev => {
    const btn = ev.target.closest("button");
    if (!btn) return;
    if (btn.dataset.ecPick) ecCurrent = btn.dataset.ecPick;
    else if (btn.hasAttribute("data-ec-add")) {
      const r = ExpertChallenge.add(caseData, { expertId: wrap.querySelector("[data-ec-new]").value });
      if (r.error) return notify(r.error, "error");
      ecCurrent = r.challenge.id; saveCaseState();
    } else if (btn.hasAttribute("data-ec-remove")) { ExpertChallenge.remove(caseData, ecCurrent); ecCurrent = null; saveCaseState(); }
    else if (btn.hasAttribute("data-ec-draft")) { const r = draftExpertChallenge(ecCurrent); if (r) notify(`Drafted: ${r.title}.`, "success"); return; }
    else if (btn.hasAttribute("data-ec-experts")) { wrap.closest("dialog")?.close(); openExperts(); return; }
    else return;
    draw();
  });
  await openDialog({ title: "Challenge their expert", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
