// Function Module: Federal court: removal or remand (#658). Case → Federal court: whether the case could be
// removed, the 30-day dates, the remand checklist and draft, and switching the case's court after removal.
window.rmEsc = function rmEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };
window.rmPicked = null;

/** Drafts the motion to remand and the proposed order; returns { title } or { error } */
window.draftRemandMotion = function draftRemandMotion(grounds = null) {
  if (!Removal.isRemoved(caseData)) return { error: "Enter the date the case was removed first." };
  const ctx = getDocumentContext();
  const chrome = courtDocumentChrome();
  const role = ctx.activeRole || "Plaintiff", other = ctx.opposingRole || "Defendant";
  const wrap = body => `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 2; padding: 20px;">${body}</div>`;
  const t = "MOTION TO REMAND";
  createDraft("motion-remand", "Motion to remand", wrap(`${chrome.courtHeader(ctx)}${chrome.caption(ctx, t)}${chrome.titleBlock(t)}${Removal.motionHtml(caseData, { role, other, grounds })}${chrome.signatureBlock(ctx)}${chrome.certificateOfService(ctx, t)}`));
  const o = "[PROPOSED] ORDER GRANTING MOTION TO REMAND";
  createDraft("proposed-order", "Proposed order (remand)", wrap(`${chrome.courtHeader(ctx)}${chrome.caption(ctx, o)}${chrome.titleBlock(o)}${Removal.proposedOrderHtml(caseData, { role })}`));
  saveCaseState();
  return { title: "Motion to remand" };
};

window.renderRemoval = function renderRemoval(wrap) {
  const r = Removal.state(caseData), a = Removal.assess(caseData), fmt = d => (d ? DiscoveryResponse.formatDate(d) || d : "");
  const info = caseData.caseInfo || {};
  if (!r.forumState && info.jurisdiction && info.jurisdiction !== "US") r.forumState = String(info.jurisdiction).toUpperCase();
  const grounds = Removal.remandGrounds(caseData);
  if (!rmPicked) rmPicked = new Set(grounds.map(g => g.id));
  const field = (k, label, type = "text", val = r[k], extra = "") => `<label>${label} <input class="field-input" type="${type}" data-rm="${k}" value="${rmEsc(val == null ? "" : val)}"${extra}></label>`;
  wrap.innerHTML = `
    <p class="field-hint">A case filed in state court can be moved (removed) to federal court if it could have been filed there, within 30 days of service (${rmEsc(Removal.LAW.time)}). A removed case can be sent back (remanded) (${rmEsc(Removal.LAW.remand)}).</p>
    <div class="rm-fields">
      ${field("forumState", "State where it was filed")}
      ${field("servedOn", "Defendant served on", "date")}
      ${field("plaintiffStates", "Plaintiffs' states of citizenship", "text", (r.plaintiffStates || []).join(", "), ' placeholder="GA"')}
      ${field("defendantStates", "Defendants' states of citizenship", "text", (r.defendantStates || []).join(", "), ' placeholder="FL, DE"')}
      ${field("amount", "Amount in controversy ($)", "number", r.amount || "", ' min="0" step="1"')}
      ${field("removedOn", "Removed on (notice of removal filed)", "date")}
      ${field("removedBy", "Removed by")}
      <label>Every served defendant joined? <select class="field-input" data-rm="consented">
        <option value=""${r.consented == null ? " selected" : ""}>Not known</option><option value="true"${r.consented === true ? " selected" : ""}>Yes</option><option value="false"${r.consented === false ? " selected" : ""}>No</option></select></label>
    </div>
    <section class="rm-assess"><h4>${a.removable ? "Looks removable" : "Doesn't look removable"}</h4>
      <ul>${a.notes.map(n => `<li>${rmEsc(n)}</li>`).join("")}</ul>
      ${r.servedOn && !r.removedOn ? `<p class="rm-date">Last day to remove: <strong>${rmEsc(fmt(Removal.removeBy(caseData)))}</strong></p>` : ""}
    </section>
    ${r.removedOn ? `<section class="rm-remand"><h4>Motion to remand</h4>
      <p class="rm-date">Due for procedural defects: <strong>${rmEsc(fmt(Removal.remandBy(caseData)))}</strong>. Lack of jurisdiction can be raised any time before final judgment.</p>
      ${grounds.length ? grounds.map(g => `<label class="rm-ground"><input type="checkbox" data-rm-ground="${g.id}"${rmPicked.has(g.id) ? " checked" : ""}> <strong>${rmEsc(g.label)}</strong> <span class="muted">${rmEsc(g.why)}</span></label>`).join("") : `<p class="muted">No grounds found from what's entered. You can still draft the motion and state your own.</p>`}
      <div class="rm-actions"><button type="button" class="btn btn-primary" data-rm-draft>Draft motion to remand and order</button></div>
    </section>` : ""}
    ${Removal.missing(caseData).map(m => `<p class="field-hint rm-missing">${rmEsc(m)}</p>`).join("")}
    <div class="rm-actions">
      ${info.jurisdiction === "US" ? (r.stateCourt ? `<button type="button" class="btn" data-rm-back>Case was remanded: switch back to the state court</button>` : "")
        : `<label>Federal district <input class="field-input" data-rm-district value="${rmEsc(r.federalDistrict || "")}" placeholder="Northern District of Georgia"></label><button type="button" class="btn" data-rm-federal>Case was removed: switch to federal court</button>`}
    </div>
    <p class="field-hint">Switching changes the court in captions and the rules used for deadlines. Check your court's rules; this is information, not legal advice.</p>`;
};

window.openRemoval = async function openRemoval() {
  const wrap = document.createElement("div");
  wrap.className = "removal";
  rmPicked = null;
  const draw = () => renderRemoval(wrap);
  draw();
  wrap.addEventListener("change", ev => {
    if (ev.target.dataset.rmGround) { ev.target.checked ? rmPicked.add(ev.target.dataset.rmGround) : rmPicked.delete(ev.target.dataset.rmGround); return; }
    const k = ev.target.dataset.rm;
    if (!k) return;
    Removal.set(caseData, { [k]: ev.target.value });
    if (k === "removedOn" || k === "consented" || k === "servedOn") rmPicked = null;
    saveCaseState();
    draw();
  });
  wrap.addEventListener("click", ev => {
    const btn = ev.target.closest("button");
    if (!btn) return;
    let out = null;
    if (btn.hasAttribute("data-rm-draft")) {
      out = draftRemandMotion([...rmPicked]);
      if (!out.error) notify("Drafted the motion to remand and a proposed order.", "success");
    } else if (btn.hasAttribute("data-rm-federal")) {
      out = Removal.switchToFederal(caseData, { district: wrap.querySelector("[data-rm-district]").value });
      if (!out.error) notify("The case is now set to federal court.", "success");
    } else if (btn.hasAttribute("data-rm-back")) {
      out = Removal.switchBack(caseData);
      if (!out.error) notify("The case is set back to the state court.", "success");
    } else return;
    if (out.error) { notify(out.error, "error"); return; }
    saveCaseState();
    rmPicked = null;
    draw();
  });
  await openDialog({ title: "Federal court: removal or remand", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
