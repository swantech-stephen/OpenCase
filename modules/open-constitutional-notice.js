// Function Module: Challenging a law (#699). Case → Challenging a law: drafts that attack a statute, the statute and
// challenge, notice and service on the attorney general, certification, and the drafted notice.
window.cnEsc = function cnEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };
window.cnOpts = function cnOpts() {
  const ctx = getDocumentContext();
  return { law: String((caseData.caseInfo && caseData.caseInfo.jurisdiction) || "US"), party: ctx.activeRole || "Plaintiff" };
};

/** Drafts the notice; returns { title } or { error } */
window.draftConstitutionalNotice = function draftConstitutionalNotice() {
  if (!ConstitutionalNotice.state(caseData).statute) return { error: "Name the statute first." };
  const ctx = getDocumentContext(), chrome = courtDocumentChrome(), t = "NOTICE OF CONSTITUTIONAL QUESTION";
  const wrap = body => `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 2; padding: 20px;">${body}</div>`;
  const ag = `<p style="text-align: center; margin: 12px 0 0;"><strong>CERTIFICATE OF SERVICE ON THE ATTORNEY GENERAL</strong></p>${ConstitutionalNotice.agServiceHtml(caseData)}`;
  createDraft("notice", "Notice of constitutional question", wrap(`${chrome.courtHeader(ctx)}${chrome.caption(ctx, t)}${chrome.titleBlock(t)}${ConstitutionalNotice.noticeHtml(caseData, cnOpts())}${chrome.signatureBlock(ctx)}${ag}${chrome.certificateOfService(ctx, t)}`));
  saveCaseState();
  return { title: "Notice of constitutional question" };
};

window.renderConstitutionalNotice = function renderConstitutionalNotice(wrap) {
  const C = ConstitutionalNotice, v = C.state(caseData), found = C.detect(caseData);
  const date = (k, label) => `<label>${cnEsc(label)} <input type="date" class="field-input" data-cn="${k}" value="${cnEsc(v[k] || "")}"></label>`;
  const pick = (k, label, opts) => `<label>${cnEsc(label)} <select class="field-input" data-cn="${k}">${Object.entries(opts).map(([key, d]) => `<option value="${key}"${v[k] === key ? " selected" : ""}>${cnEsc(d)}</option>`).join("")}</select></label>`;
  wrap.innerHTML = `
    <p class="field-hint">If you argue that a law is unconstitutional, the attorney general must get notice so the government can defend it.</p>
    ${found.length ? `<h4>Found in your drafts</h4><ul class="cn-found">${found.map((f, i) => `<li><strong>${cnEsc(f.title)}</strong>: ${cnEsc(f.statute)} <span class="muted">“${cnEsc(f.sentence)}”</span> <button type="button" class="btn btn-sm" data-cn-use="${i}">Use this</button></li>`).join("")}</ul>` : ""}
    <div class="cn-fields">
      <label>Statute or ordinance <input class="field-input" data-cn="statute" value="${cnEsc(v.statute)}" placeholder="e.g. O.C.G.A. § 16-11-37"></label>
      <label>Raised in <input class="field-input" data-cn="paper" value="${cnEsc(v.paper)}" placeholder="e.g. Plaintiff's motion for summary judgment"></label>
      ${pick("level", "Whose law", C.LEVELS)}${pick("challenge", "Challenge", C.CHALLENGES)}
      ${pick("govParty", "Is that government a party?", C.GOV)}${date("filedOn", "Notice filed on")}
      ${date("servedOn", "Attorney general served on")}${date("certifiedOn", "Court certified on")}
    </div>
    ${C.warnings(caseData, cnOpts()).map(w => `<p class="field-hint cn-warn">${cnEsc(w)}</p>`).join("")}
    <div class="cn-actions"><button type="button" class="btn btn-primary" data-cn-draft>Draft the notice</button></div>`;
  wrap._found = found;
};

window.openConstitutionalNotice = async function openConstitutionalNotice() {
  const wrap = document.createElement("div");
  wrap.className = "constitutional-notice";
  const draw = () => renderConstitutionalNotice(wrap);
  draw();
  wrap.addEventListener("change", ev => {
    const t = ev.target;
    if (!t.dataset.cn) return;
    ConstitutionalNotice.set(caseData, { [t.dataset.cn]: t.value });
    saveCaseState();
    draw();
  });
  wrap.addEventListener("click", ev => {
    const btn = ev.target.closest("button");
    if (!btn) return;
    if (btn.dataset.cnUse != null) {
      const f = wrap._found[Number(btn.dataset.cnUse)];
      ConstitutionalNotice.set(caseData, { statute: f.statute, paper: f.title, level: /U\.?\s?S\.?\s?C/.test(f.statute) ? "federal" : "state" });
      saveCaseState();
      draw();
    } else if (btn.hasAttribute("data-cn-draft")) {
      const out = draftConstitutionalNotice();
      notify(out.error || "Drafted the notice of constitutional question.", out.error ? "error" : "success");
    }
  });
  await openDialog({ title: "Challenging a law", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
