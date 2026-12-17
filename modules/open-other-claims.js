// Function Module: Claims against others (#692, #693). Case → Bring in another party: a third-party complaint against
// someone new who may owe us for what we're sued for, or a cross-claim against a co-party; the warnings, the drafts,
// and the no-leave deadline on Deadlines.
window.ocEsc = function ocEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };
window.ocOpts = function ocOpts() {
  const ctx = getDocumentContext(), info = ctx.info || {};
  const split = s => String(s || "").split(/\s*(?:;|,? and |&)\s*/i).map(x => x.trim()).filter(Boolean);
  return { law: String((caseData.caseInfo && caseData.caseInfo.jurisdiction) || "US"), us: ctx.activeParty || ctx.activeRole || "Defendant",
    parties: [...split(info.plaintiff || ctx.plaintiff), ...split(info.defendant || ctx.defendant)] };
};

/** Drafts the pleading for a claim (or, with leave: true, the motion for leave); returns { title } or { error } */
window.draftOtherClaim = function draftOtherClaim(id, { leave = false } = {}) {
  const item = OtherClaims.state(caseData).items.find(x => x.id === id);
  if (!item) return { error: "No such claim." };
  if (leave && item.kind !== "third-party") return { error: "Leave is only needed for a third-party complaint." };
  const ctx = getDocumentContext(), chrome = courtDocumentChrome(), o = ocOpts();
  const t = leave ? "MOTION FOR LEAVE TO FILE THIRD-PARTY COMPLAINT" : item.kind === "third-party" ? "THIRD-PARTY COMPLAINT" : "CROSS-CLAIM";
  const title = leave ? `Motion for leave: third-party complaint against ${item.against}` : `${item.kind === "third-party" ? "Third-party complaint" : "Cross-claim"} against ${item.against}`;
  const body = leave ? OtherClaims.leaveMotionHtml(caseData, item, o) : OtherClaims.pleadingHtml(caseData, item, o);
  const wrap = b => `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 2; padding: 20px;">${b}</div>`;
  createDraft(leave ? "motion" : "pleading", title, wrap(`${chrome.courtHeader(ctx)}${chrome.caption(ctx, t)}${chrome.titleBlock(t)}${body}${chrome.signatureBlock(ctx)}${chrome.certificateOfService(ctx, t)}`));
  saveCaseState();
  return { title };
};

window.renderOtherClaims = function renderOtherClaims(wrap) {
  const O = OtherClaims, v = O.state(caseData), o = ocOpts(), by = O.noLeaveBy(caseData, o);
  wrap.innerHTML = `
    <p class="field-hint">If someone who isn't in the case may have to pay us back for what we're sued for, a third-party complaint brings them in. A claim against someone already on our side of the case is a cross-claim.</p>
    <div class="oc-fields"><label>Our answer was served on <input type="date" class="field-input" data-oc-answer value="${ocEsc(v.answerServedOn || "")}"></label>
      ${by ? `<p class="oc-by">Third-party complaint without leave by <strong>${ocEsc(window.DiscoveryResponse?.formatDate ? DiscoveryResponse.formatDate(by) : by)}</strong></p>` : ""}</div>
    ${v.items.map(item => `
      <section class="oc-item" data-oc-id="${ocEsc(item.id)}">
        <h4>${ocEsc(item.kind === "third-party" ? "Third-party complaint" : "Cross-claim")} against ${ocEsc(item.against)} <button type="button" class="btn btn-sm" data-oc-remove aria-label="Remove the claim against ${ocEsc(item.against)}">Remove</button></h4>
        <label class="oc-block">Basis <select class="field-input" data-oc="basis">${Object.entries(O.BASES).map(([k, d]) => `<option value="${k}"${item.basis === k ? " selected" : ""}>${ocEsc(d)}</option>`).join("")}</select></label>
        <label class="oc-block">The facts that make them liable <textarea class="field-input" rows="3" data-oc="facts">${ocEsc(item.facts)}</textarea></label>
        <div class="oc-fields"><label>What we ask for <input class="field-input" data-oc="relief" value="${ocEsc(item.relief)}" placeholder="All or part of any amount we're found to owe"></label>
          <label>Filed on <input type="date" class="field-input" data-oc="filedOn" value="${ocEsc(item.filedOn)}"></label></div>
        ${O.warnings(caseData, item, o).map(w => `<p class="field-hint oc-warn">${ocEsc(w)}</p>`).join("")}
        <div class="oc-actions"><button type="button" class="btn btn-primary" data-oc-draft>Draft the ${item.kind === "third-party" ? "third-party complaint" : "cross-claim"}</button>
          ${O.needsLeave(caseData, item, o) ? `<button type="button" class="btn" data-oc-leave>Draft motion for leave</button>` : ""}</div>
      </section>`).join("")}
    <fieldset class="oc-add"><legend>Add a claim</legend>
      <select class="field-input" data-oc-new="kind" aria-label="Kind of claim"><option value="">Kind of claim</option>${Object.entries(O.KINDS).map(([k, d]) => `<option value="${k}">${ocEsc(d)}</option>`).join("")}</select>
      <input class="field-input" data-oc-new="against" placeholder="Against whom" aria-label="Against whom" list="oc-parties">
      <datalist id="oc-parties">${o.parties.map(p => `<option value="${ocEsc(p)}">`).join("")}</datalist>
      <select class="field-input" data-oc-new="basis" aria-label="Basis"><option value="">Basis</option>${Object.entries(O.BASES).map(([k, d]) => `<option value="${k}">${ocEsc(d)}</option>`).join("")}</select>
      <button type="button" class="btn" data-oc-add>Add</button>
    </fieldset>
    <p class="field-hint">Check your court's rules. Drafts only; this is information, not legal advice.</p>`;
};

window.openOtherClaims = async function openOtherClaims() {
  const wrap = document.createElement("div");
  wrap.className = "other-claims";
  const draw = () => renderOtherClaims(wrap);
  draw();
  wrap.addEventListener("change", ev => {
    const t = ev.target;
    if (t.hasAttribute("data-oc-answer")) OtherClaims.setAnswerServed(caseData, t.value);
    else if (t.dataset.oc) OtherClaims.update(caseData, t.closest("[data-oc-id]").dataset.ocId, { [t.dataset.oc]: t.value });
    else return;
    saveCaseState();
    draw();
  });
  wrap.addEventListener("click", ev => {
    const btn = ev.target.closest("button");
    if (!btn) return;
    const id = btn.closest("[data-oc-id]")?.dataset.ocId;
    if (btn.hasAttribute("data-oc-add")) {
      const out = OtherClaims.add(caseData, Object.fromEntries([...wrap.querySelectorAll("[data-oc-new]")].map(el => [el.dataset.ocNew, el.value])));
      if (out.error) { notify(out.error, "error"); return; }
    } else if (btn.hasAttribute("data-oc-remove")) OtherClaims.remove(caseData, id);
    else if (btn.hasAttribute("data-oc-draft") || btn.hasAttribute("data-oc-leave")) {
      const out = draftOtherClaim(id, { leave: btn.hasAttribute("data-oc-leave") });
      notify(out.error || `Drafted: ${out.title}.`, out.error ? "error" : "success");
      return;
    } else return;
    saveCaseState();
    draw();
  });
  await openDialog({ title: "Bring in another party", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
