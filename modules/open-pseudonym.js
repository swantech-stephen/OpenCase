// Function Module: Proceed under a pseudonym (#712). Case → Keep my name private: the sensitive matter and the harm,
// the factors courts weigh, drafts that still show the true name (with one-click replace), and the drafted motion and
// sealed notice of true name.
window.psEsc = function psEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };
window.psOpts = function psOpts() {
  const ctx = getDocumentContext();
  return { law: String((caseData.caseInfo && caseData.caseInfo.jurisdiction) || "US"), party: ctx.activeRole || "Plaintiff" };
};

window.draftPseudonymMotion = function draftPseudonymMotion() {
  const ctx = getDocumentContext(), chrome = courtDocumentChrome(), o = psOpts();
  const wrap = b => `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 2; padding: 20px;">${b}</div>`;
  const doc = (title, heading, body, cos = true) => createDraft("motion", title, wrap(`${chrome.courtHeader(ctx)}${chrome.caption(ctx, heading)}${chrome.titleBlock(heading)}${body}${chrome.signatureBlock(ctx)}${cos ? chrome.certificateOfService(ctx, heading) : ""}`));
  doc("Motion to proceed under a pseudonym", "MOTION TO PROCEED UNDER A PSEUDONYM", Pseudonym.motionHtml(caseData, o));
  doc("Sealed notice of true name", "NOTICE OF TRUE NAME (FILED UNDER SEAL)", Pseudonym.noticeHtml(caseData, o), false);
  saveCaseState();
  return { title: "Motion to proceed under a pseudonym" };
};

window.renderPseudonym = function renderPseudonym(wrap) {
  const P = Pseudonym, v = P.state(caseData), o = psOpts(), e = psEsc, m = P.mentions(caseData);
  const icon = { for: "✓", against: "✗", open: "–" };
  wrap.innerHTML = `
    <p class="field-hint">Courts expect parties to use their real names. In very sensitive cases you can ask to proceed under a pseudonym like "Jane Doe"; the court weighs your need for privacy against the public's interest in open courts.</p>
    <div class="ps-fields">
      <label>Name to use <input class="field-input" data-ps="name" value="${e(v.name)}"></label>
      <label>True name (kept private) <input class="field-input" data-ps="trueName" value="${e(v.trueName)}" autocomplete="off"></label>
      <label>Does the other side know who you are? <select class="field-input" data-ps="theyKnow">${Object.entries(P.KNOWS).map(([k, d]) => `<option value="${k}"${v.theyKnow === k ? " selected" : ""}>${e(d)}</option>`).join("")}</select></label>
      <label>Has your identity in this matter already been made public? <select class="field-input" data-ps="public"><option value=""${v.public == null ? " selected" : ""}>Not sure</option><option value="false"${v.public === false ? " selected" : ""}>No</option><option value="true"${v.public === true ? " selected" : ""}>Yes</option></select></label>
    </div>
    <h4>Why it's sensitive</h4>
    <div class="ps-matters">${Object.entries(P.MATTERS).map(([k, d]) => `<label><input type="checkbox" data-ps-matter="${k}"${v.matters.includes(k) ? " checked" : ""}> ${e(d)}</label>`).join("")}</div>
    <textarea class="field-input ps-harm" data-ps="harm" placeholder="The specific harm if your name is made public" aria-label="Harm from disclosure">${e(v.harm)}</textarea>
    <h4>What courts weigh</h4>
    <ul class="ps-factors">${P.weigh(caseData).map(f => `<li class="ps-${f.result}"><span aria-hidden="true">${icon[f.result]}</span> ${e(f.label)} <span class="ps-res">(${f.result === "for" ? "favors you" : f.result === "against" ? "weighs against" : "not shown yet"})</span></li>`).join("")}</ul>
    ${m.length ? `<div class="ps-mentions"><strong>Your true name appears in ${m.length} draft${m.length === 1 ? "" : "s"}</strong>: ${m.map(d => `${e(d.title)} (${d.count})`).join(", ")}
      <button type="button" class="btn btn-small" data-ps-replace>Replace with ${e(v.name)}</button></div>` : ""}
    <div class="ps-fields"><label>Motion filed on <input type="date" class="field-input" data-ps="filedOn" value="${e(v.filedOn)}"></label>
      <label>Ruling <select class="field-input" data-ps="outcome">${Object.entries(P.OUTCOMES).map(([k, d]) => `<option value="${k}"${v.outcome === k ? " selected" : ""}>${e(d)}</option>`).join("")}</select></label></div>
    ${P.warnings(caseData, o).map(t => `<p class="field-hint ps-warn">${e(t)}</p>`).join("")}
    <div class="ps-actions"><button type="button" class="btn btn-primary" data-ps-draft>Draft the motion and sealed notice</button></div>`;
};

window.openPseudonym = async function openPseudonym() {
  const wrap = document.createElement("div");
  wrap.className = "pseudonym";
  const draw = () => renderPseudonym(wrap);
  draw();
  wrap.addEventListener("change", ev => {
    const t = ev.target;
    if (t.dataset.psMatter) Pseudonym.toggleMatter(caseData, t.dataset.psMatter, t.checked);
    else if (t.dataset.ps) Pseudonym.set(caseData, { [t.dataset.ps]: t.dataset.ps === "public" ? (t.value === "" ? null : t.value) : t.value });
    else return;
    saveCaseState();
    draw();
  });
  wrap.addEventListener("click", ev => {
    const btn = ev.target.closest("button");
    if (!btn) return;
    if (btn.hasAttribute("data-ps-replace")) {
      const n = Pseudonym.replaceInDrafts(caseData);
      saveCaseState();
      notify(`Replaced the true name ${n} time${n === 1 ? "" : "s"} in drafts. Check exhibits too.`, "success");
      draw();
    } else if (btn.hasAttribute("data-ps-draft")) {
      draftPseudonymMotion();
      notify("Drafted the motion and the sealed notice of true name.", "success");
    }
  });
  await openDialog({ title: "Keep my name private", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
