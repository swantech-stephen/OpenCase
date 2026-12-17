// Function Module: Being evicted (#697). Case → Being evicted: when the papers came, why, the defenses that may fit,
// the hearing and judgment; the answer and appeal deadlines (also on Deadlines) and a drafted answer.
window.evEsc = function evEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };
window.evOpts = function evOpts() {
  const ctx = getDocumentContext();
  return { law: String((caseData.caseInfo && caseData.caseInfo.jurisdiction) || "US"), tenant: ctx.activeRole || "Defendant", landlord: ctx.opposingRole || "Plaintiff" };
};

/** Drafts the answer; returns { title } */
window.draftEvictionAnswer = function draftEvictionAnswer() {
  const ctx = getDocumentContext(), chrome = courtDocumentChrome(), t = "ANSWER TO DISPOSSESSORY AFFIDAVIT";
  const wrap = body => `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 2; padding: 20px;">${body}</div>`;
  createDraft("answer", "Answer to the eviction", wrap(`${chrome.courtHeader(ctx)}${chrome.caption(ctx, t)}${chrome.titleBlock(t)}${Eviction.answerHtml(caseData, evOpts())}${chrome.signatureBlock(ctx)}${chrome.certificateOfService(ctx, t)}`));
  saveCaseState();
  return { title: "Answer to the eviction" };
};

window.renderEviction = function renderEviction(wrap) {
  const E = Eviction, v = E.state(caseData), o = evOpts(), due = E.answerDue(caseData, o), ad = E.appealDue(caseData, o);
  const date = (k, label) => `<label>${evEsc(label)} <input type="date" class="field-input" data-ev="${k}" value="${evEsc(v[k] || "")}"></label>`;
  const pick = (k, label, opts) => `<label>${evEsc(label)} <select class="field-input" data-ev="${k}">${Object.entries(opts).map(([key, d]) => `<option value="${key}"${v[k] === key ? " selected" : ""}>${evEsc(d)}</option>`).join("")}</select></label>`;
  wrap.innerHTML = `
    <p class="field-hint">An eviction case moves fast: the time to answer is counted in days. Fill in what you know; the deadlines also go on Deadlines.</p>
    ${due && !v.answeredOn ? `<p class="ev-due">Answer due ${evEsc(due)}</p>` : ""}${ad && !v.appealedOn ? `<p class="ev-due">Appeal due ${evEsc(ad)}</p>` : ""}
    <div class="ev-fields">${date("servedOn", "Papers served on")}${pick("served", "How they were served", E.SERVED)}
      ${pick("reason", "Reason they give", E.REASONS)}<label>Amount they claim <input class="field-input" data-ev="rentClaimed" inputmode="decimal" value="${v.rentClaimed ? (v.rentClaimed / 100).toFixed(2) : ""}" placeholder="$0.00"></label></div>
    <h4>Defenses that may fit</h4>
    <div class="ev-defenses">${Object.entries(E.DEFENSES).map(([k, d]) => `<label><input type="checkbox" data-ev-defense="${k}"${v.defenses.includes(k) ? " checked" : ""}> ${evEsc(d.label)}</label>`).join("")}</div>
    ${v.defenses.includes("other") ? `<label>Other defense <textarea class="field-input" data-ev="otherDefense">${evEsc(v.otherDefense)}</textarea></label>` : ""}
    <label>Facts that back them up <textarea class="field-input" data-ev="facts" placeholder="Dates, amounts paid, repair requests, what the landlord said">${evEsc(v.facts)}</textarea></label>
    <div class="ev-fields">${date("answeredOn", "Answer filed on")}${date("hearingOn", "Hearing on")}${date("judgmentOn", "Judgment on")}
      <label>Judgment for <select class="field-input" data-ev="judgmentFor"><option value="">Not yet</option><option value="landlord"${v.judgmentFor === "landlord" ? " selected" : ""}>The landlord</option><option value="tenant"${v.judgmentFor === "tenant" ? " selected" : ""}>Me</option></select></label>
      ${v.judgmentFor === "landlord" ? date("appealedOn", "Appeal filed on") : ""}</div>
    ${E.warnings(caseData, o).map(w => `<p class="field-hint ev-warn">${evEsc(w)}</p>`).join("")}
    <div class="ev-actions"><button type="button" class="btn btn-primary" data-ev-draft>Draft the answer</button></div>`;
};

window.openEviction = async function openEviction() {
  const wrap = document.createElement("div");
  wrap.className = "eviction";
  const draw = () => renderEviction(wrap);
  draw();
  wrap.addEventListener("change", ev => {
    const t = ev.target;
    if (t.dataset.evDefense) Eviction.set(caseData, t.checked ? { addDefense: t.dataset.evDefense } : { removeDefense: t.dataset.evDefense });
    else if (t.dataset.ev) Eviction.set(caseData, { [t.dataset.ev]: t.value });
    else return;
    saveCaseState();
    draw();
  });
  wrap.addEventListener("click", ev => {
    if (!ev.target.closest("[data-ev-draft]")) return;
    draftEvictionAnswer();
    notify("Drafted the answer to the eviction.", "success");
  });
  await openDialog({ title: "Being evicted", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
