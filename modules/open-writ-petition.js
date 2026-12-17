// Function Module: The court won't act (#696). Case → The court won't act: what isn't happening and since when,
// whether an appeal is possible, the warnings, a request for a ruling, and the mandamus or prohibition petition.
window.wpEsc = function wpEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };
window.wpOpts = function wpOpts() {
  const ctx = getDocumentContext();
  return { law: String((caseData.caseInfo && caseData.caseInfo.jurisdiction) || "US"), party: ctx.activeRole || "Plaintiff" };
};

/** kind: request | petition. Returns { title }. */
window.draftWrit = function draftWrit(kind) {
  const W = WritPetition, o = wpOpts(), ctx = getDocumentContext(), chrome = courtDocumentChrome(), v = W.state(caseData);
  const writ = W.kind(v) === "prohibition" ? "PROHIBITION" : "MANDAMUS";
  const [type, title, heading, body] = kind === "petition"
    ? ["petition", `Petition for a writ of ${writ.toLowerCase()}`, `PETITION FOR A WRIT OF ${writ}`, W.petitionHtml(caseData, { ...o, party: o.party === "Plaintiff" || o.party === "Defendant" ? "Petitioner" : o.party })]
    : ["notice", "Request for a ruling", "NOTICE OF MOTION READY FOR DECISION AND REQUEST FOR RULING", W.requestHtml(caseData, o)];
  const wrap = b => `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 2; padding: 20px;">${b}</div>`;
  createDraft(type, title, wrap(`${chrome.courtHeader(ctx)}${chrome.caption(ctx, heading)}${chrome.titleBlock(heading)}${body}${chrome.signatureBlock(ctx)}${chrome.certificateOfService(ctx, heading)}`));
  saveCaseState();
  return { title };
};

window.renderWritPetition = function renderWritPetition(wrap) {
  const W = WritPetition, v = W.state(caseData), o = wpOpts();
  const date = (k, label) => `<label>${wpEsc(label)} <input type="date" class="field-input" data-wp="${k}" value="${wpEsc(v[k] || "")}"></label>`;
  const pick = (k, label, opts) => `<label>${wpEsc(label)} <select class="field-input" data-wp="${k}">${Object.entries(opts).map(([key, d]) => `<option value="${key}"${v[k] === key ? " selected" : ""}>${wpEsc(d)}</option>`).join("")}</select></label>`;
  wrap.innerHTML = `
    <p class="field-hint">When a court or official won't do something they must, start with a written request. A writ of ${W.kind(v)} is the last step, and is rarely granted.</p>
    <div class="wp-fields">${pick("problem", "What's happening", W.PROBLEMS)}${pick("appeal", "Can you appeal it?", W.APPEAL)}
      <label class="wp-wide">${v.problem === "noRuling" ? "Which motion" : "What you asked for"} <input class="field-input" data-wp="what" value="${wpEsc(v.what)}" placeholder="${v.problem === "noRuling" ? "e.g. Plaintiff's motion to compel" : "e.g. to file my notice of appeal"}"></label>
      ${date("pendingSince", v.problem === "noRuling" ? "Motion filed on" : "Asked on")}${date("requestedOn", "Request for a ruling filed on")}</div>
    ${W.warnings(caseData, o).map(w => `<p class="field-hint wp-warn">${wpEsc(w)}</p>`).join("")}
    <div class="wp-actions">${v.problem === "noRuling" ? `<button type="button" class="btn${v.requestedOn ? "" : " btn-primary"}" data-wp-draft="request">Draft a request for a ruling</button>` : ""}
      <button type="button" class="btn${v.problem !== "noRuling" || v.requestedOn ? " btn-primary" : ""}" data-wp-draft="petition">Draft the petition</button></div>`;
};

window.openWritPetition = async function openWritPetition() {
  const wrap = document.createElement("div");
  wrap.className = "writ-petition";
  const draw = () => renderWritPetition(wrap);
  draw();
  wrap.addEventListener("change", ev => {
    const t = ev.target;
    if (!t.dataset.wp) return;
    WritPetition.set(caseData, { [t.dataset.wp]: t.value });
    saveCaseState();
    draw();
  });
  wrap.addEventListener("click", ev => {
    const btn = ev.target.closest("[data-wp-draft]");
    if (!btn) return;
    const out = draftWrit(btn.dataset.wpDraft);
    notify(`Drafted: ${out.title}.`, "success");
  });
  await openDialog({ title: "The court won't act", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
