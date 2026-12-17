// Function Module: Need more discovery before answering summary judgment (#726). Motions → Need more discovery
// first: the response date, each fact still needed with why it matters, the discovery that would find it (our
// requests still waiting, or a plan) and why it isn't done; then the declaration and the response section.
window.sdEsc = function sdEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };
window.sdOpts = function sdOpts() {
  const ctx = getDocumentContext();
  return { law: String((caseData.caseInfo && caseData.caseInfo.jurisdiction) || "US"), party: ctx.activeRole || "Plaintiff", name: ctx.activeParty || "[Name]" };
};

window.draftSjDiscovery = function draftSjDiscovery() {
  const ctx = getDocumentContext(), chrome = courtDocumentChrome(), o = sdOpts(), ga = /^GA$/i.test(o.law);
  const wrap = b => `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 2; padding: 20px;">${b}</div>`;
  const doc = (title, heading, body, cos) => createDraft("motion", title, wrap(`${chrome.courtHeader(ctx)}${chrome.caption(ctx, heading)}${chrome.titleBlock(heading)}${body}${chrome.signatureBlock(ctx)}${cos ? chrome.certificateOfService(ctx, heading) : ""}`));
  const decl = ga ? "Affidavit in support of more time for discovery" : "Declaration in support of more time for discovery";
  doc("Request to deny or defer summary judgment for discovery", `REQUEST TO DENY OR DEFER SUMMARY JUDGMENT UNDER ${ga ? "O.C.G.A. § 9-11-56(f)" : "RULE 56(d)"}`, SjDiscovery.responseHtml(caseData, o), true);
  doc(decl, decl.toUpperCase(), SjDiscovery.declarationHtml(caseData, o), false);
  saveCaseState();
  return { title: "Request to deny or defer summary judgment for discovery" };
};

window.renderSjDiscovery = function renderSjDiscovery(wrap) {
  const S = SjDiscovery, v = S.state(caseData), o = sdOpts(), e = sdEsc, reqs = S.ourRequests(caseData), due = S.responseDue(caseData, o);
  const date = (k, label) => `<label>${label} <input type="date" class="field-input" data-sd="${k}" value="${e(v[k])}"></label>`;
  wrap.innerHTML = `
    <p class="field-hint">If their motion for summary judgment came before you could finish discovery, you can ask the court to wait or deny it for now (${e(S.rule(o.law))}). You must name each fact you need and show you've been diligent.</p>
    <div class="sd-fields">
      ${date("motionServedOn", "Their motion served on")}
      <label>Your response due <input type="date" class="field-input" data-sd="responseDue" value="${e(v.responseDue || due)}"></label>
      ${date("cutoff", "Discovery cutoff")}
      ${date("filedOn", "You filed on")}
      <label>Ruling <select class="field-input" data-sd="outcome">${Object.entries(S.OUTCOMES).map(([k, d]) => `<option value="${k}"${v.outcome === k ? " selected" : ""}>${e(d)}</option>`).join("")}</select></label>
    </div>
    <h4>Facts you need</h4>
    ${v.facts.map(f => `<div class="sd-fact" data-sd-fact="${e(f.id)}">
      <label>Fact you need <textarea class="field-input" data-sd-f="fact">${e(f.fact)}</textarea></label>
      <label>Why it matters (what it would dispute) <textarea class="field-input" data-sd-f="matters">${e(f.matters)}</textarea></label>
      ${reqs.length ? `<div class="sd-refs"><span>Your requests that ask for it</span>${reqs.map(r => `<label title="${e(r.text)}"><input type="checkbox" data-sd-ref="${e(r.ref)}"${f.refs.includes(r.ref) ? " checked" : ""}> ${e(r.label)} <span class="sd-status">${r.waiting ? "waiting" : "answered"}</span></label>`).join("")}</div>` : ""}
      <label>Other discovery that would find it <input class="field-input" data-sd-f="plan" value="${e(f.plan)}" placeholder="e.g. deposition of the store manager; subpoena to the bank"></label>
      <label>Why you don't have it yet <input class="field-input" data-sd-f="why" value="${e(f.why)}" placeholder="e.g. they haven't answered; the witness was unavailable"></label>
      <button type="button" class="btn btn-small" data-sd-remove>Remove</button>
    </div>`).join("")}
    <div class="sd-add"><input class="field-input" data-sd-new placeholder="A fact you need, e.g. who inspected the stairs before the fall"><button type="button" class="btn btn-small" data-sd-add>Add fact</button></div>
    ${S.warnings(caseData, o).map(t => `<p class="field-hint sd-warn">${e(t)}</p>`).join("")}
    <div class="sd-actions"><button type="button" class="btn btn-primary" data-sd-draft>Draft the request and ${/^GA$/i.test(o.law) ? "affidavit" : "declaration"}</button></div>`;
};

window.openSjDiscovery = async function openSjDiscovery() {
  const wrap = document.createElement("div");
  wrap.className = "sj-discovery";
  const draw = () => renderSjDiscovery(wrap);
  draw();
  wrap.addEventListener("change", ev => {
    const t = ev.target, card = t.closest("[data-sd-fact]");
    if (card && t.dataset.sdRef) {
      const f = SjDiscovery.state(caseData).facts.find(x => x.id === card.dataset.sdFact);
      SjDiscovery.setFact(caseData, f.id, { refs: t.checked ? [...f.refs, t.dataset.sdRef] : f.refs.filter(r => r !== t.dataset.sdRef) });
    } else if (card && t.dataset.sdF) SjDiscovery.setFact(caseData, card.dataset.sdFact, { [t.dataset.sdF]: t.value });
    else if (t.dataset.sd) SjDiscovery.set(caseData, { [t.dataset.sd]: t.value });
    else return;
    saveCaseState();
    draw();
  });
  wrap.addEventListener("click", ev => {
    const btn = ev.target.closest("button");
    if (!btn) return;
    if (btn.hasAttribute("data-sd-add")) {
      const r = SjDiscovery.addFact(caseData, { fact: wrap.querySelector("[data-sd-new]").value });
      if (r.error) return notify(r.error, "error");
    } else if (btn.hasAttribute("data-sd-remove")) SjDiscovery.removeFact(caseData, btn.closest("[data-sd-fact]").dataset.sdFact);
    else if (btn.hasAttribute("data-sd-draft")) { draftSjDiscovery(); notify("Drafted the request and the declaration.", "success"); return; }
    else return;
    saveCaseState();
    draw();
  });
  await openDialog({ title: "Need more discovery first", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
