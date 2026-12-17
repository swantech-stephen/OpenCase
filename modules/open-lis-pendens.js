// Function Module: Notice of lis pendens (#673). Case → Notice of lis pendens: the counts that involve the land,
// the property's legal description, the notice, where and when it was recorded, and the cancellation when the case ends.
window.lpEsc = function lpEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };
window.lpLaw = function lpLaw() { return String((caseData.caseInfo && caseData.caseInfo.jurisdiction) || "US"); };
window.lpOpts = function lpOpts() {
  const ctx = getDocumentContext();
  const court = ctx.countyName ? `${ctx.court.charAt(0) + ctx.court.slice(1).toLowerCase()} of ${ctx.countyName} County` : (ctx.info.courtType || "");
  let filedOn = "";
  try { filedOn = CaseActivity.status(caseData).filedOn || ""; } catch { /* no activity record */ }
  return { law: lpLaw(), court, plaintiff: ctx.plaintiff, defendant: ctx.defendant, caseNumber: ctx.caseNo, filedOn };
};

/** Drafts the notice (or, with cancel, the cancellation); returns { title } or { error } */
window.draftLisPendens = function draftLisPendens({ cancel = false } = {}) {
  const s = LisPendens.state(caseData);
  if (!s.properties.length) return { error: "Add the property first." };
  if (cancel && !s.recordedOn) return { error: "Enter when the notice was recorded first." };
  const ctx = getDocumentContext();
  const chrome = courtDocumentChrome();
  const wrap = body => `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 2; padding: 20px;">${body}</div>`;
  const t = cancel ? "CANCELLATION OF NOTICE OF LIS PENDENS" : "NOTICE OF LIS PENDENS";
  const body = cancel ? LisPendens.cancellationHtml(caseData, lpOpts()) : LisPendens.noticeHtml(caseData, lpOpts());
  const title = cancel ? "Cancellation of lis pendens" : "Notice of lis pendens";
  createDraft("notice", title, wrap(`${chrome.courtHeader(ctx)}${chrome.caption(ctx, t)}${chrome.titleBlock(t)}${body}${chrome.signatureBlock(ctx)}`));
  saveCaseState();
  return { title };
};

window.renderLisPendens = function renderLisPendens(wrap) {
  const s = LisPendens.state(caseData), law = lpLaw(), counts = LisPendens.propertyCounts(caseData);
  wrap.innerHTML = `
    <p class="field-hint">When the case claims an interest in land (title, possession, a lien, undoing a transfer), a notice recorded in the county land records warns buyers and lenders. It has to describe the property exactly.</p>
    ${counts.length ? `<p class="lp-ok">Counts that involve the property: ${counts.map(c => `<strong>${lpEsc(c.title)}</strong> (${lpEsc(c.match)})`).join("; ")}</p>` : ""}
    <label class="lp-block">Relief sought as to the property <input class="field-input" data-lp="relief" value="${lpEsc(s.relief || "")}" placeholder="For example: quiet title in Plaintiff; set aside the deed"></label>
    <h4>Property</h4>
    <ol class="lp-props">${s.properties.map((p, i) => `<li><div>${lpEsc(p.description || p.address)}</div><span class="muted">${[p.county && `${p.county} County`, p.parcel && `Parcel ${p.parcel}`, p.owner && `Owner: ${p.owner}`].filter(Boolean).map(lpEsc).join(" · ")}</span> <button type="button" class="btn btn-sm" data-lp-remove="${i}" aria-label="Remove property ${i + 1}">Remove</button></li>`).join("")}</ol>
    <div class="lp-add">
      <label class="lp-block">Legal description (copy it from the deed) <textarea class="field-input" rows="3" data-lp-new="description"></textarea></label>
      <div class="lp-fields">
        <label>County <input class="field-input" data-lp-new="county"></label>
        <label>Parcel ID <input class="field-input" data-lp-new="parcel"></label>
        <label>Owner of record <input class="field-input" data-lp-new="owner"></label>
        <label>Street address <input class="field-input" data-lp-new="address"></label>
      </div>
      <button type="button" class="btn" data-lp-add>Add property</button>
    </div>
    <h4>Recording</h4>
    <div class="lp-fields">
      <label>Recorded on <input class="field-input" type="date" data-lp="recordedOn" value="${lpEsc(s.recordedOn || "")}"></label>
      <label>Deed book <input class="field-input" data-lp="book" value="${lpEsc(s.book || "")}"></label>
      <label>Page <input class="field-input" data-lp="page" value="${lpEsc(s.page || "")}"></label>
      <label>Case ended on <input class="field-input" type="date" data-lp="endedOn" value="${lpEsc(s.endedOn || "")}"></label>
      <label>Cancellation recorded on <input class="field-input" type="date" data-lp="cancelledOn" value="${lpEsc(s.cancelledOn || "")}"></label>
    </div>
    ${LisPendens.warnings(caseData, { law }).map(w => `<p class="field-hint lp-warn">${lpEsc(w)}</p>`).join("")}
    <div class="lp-actions"><button type="button" class="btn btn-primary" data-lp-draft>Draft the notice</button>${s.recordedOn ? `<button type="button" class="btn" data-lp-cancel>Draft the cancellation</button>` : ""}</div>
    <p class="field-hint">Ask the clerk how they want it recorded (some need a cover sheet or a fee). Drafts only; this is information, not legal advice.</p>`;
};

window.openLisPendens = async function openLisPendens() {
  const wrap = document.createElement("div");
  wrap.className = "lis-pendens";
  const draw = () => renderLisPendens(wrap);
  draw();
  wrap.addEventListener("change", ev => {
    if (!ev.target.dataset.lp) return;
    LisPendens.set(caseData, { [ev.target.dataset.lp]: ev.target.value });
    saveCaseState();
    draw();
  });
  wrap.addEventListener("click", ev => {
    const btn = ev.target.closest("button");
    if (!btn) return;
    if (btn.hasAttribute("data-lp-add")) {
      const p = Object.fromEntries([...wrap.querySelectorAll("[data-lp-new]")].map(el => [el.dataset.lpNew, el.value]));
      const out = LisPendens.addProperty(caseData, p);
      if (out.error) { notify(out.error, "error"); return; }
    } else if (btn.dataset.lpRemove != null) {
      LisPendens.state(caseData).properties.splice(Number(btn.dataset.lpRemove), 1);
    } else if (btn.hasAttribute("data-lp-draft") || btn.hasAttribute("data-lp-cancel")) {
      const out = draftLisPendens({ cancel: btn.hasAttribute("data-lp-cancel") });
      notify(out.error || `Drafted the ${out.title.toLowerCase()}.`, out.error ? "error" : "success");
      return;
    } else return;
    saveCaseState();
    draw();
  });
  await openDialog({ title: "Notice of lis pendens", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
