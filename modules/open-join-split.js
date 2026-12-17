// Function Module: Join or split cases (#681). Case → Join or split cases: consolidate with a related case, sever a
// misjoined party or claim, or try issues separately; the factors courts weigh, warnings, and the drafts.
window.jsEsc = function jsEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };
window.jsLaw = function jsLaw() { return String((caseData.caseInfo && caseData.caseInfo.jurisdiction) || "US"); };
window.jsOpts = function jsOpts() {
  const ctx = getDocumentContext(), info = ctx.info || {};
  const court = ctx.countyName ? `${info.courtType || "Superior Court"} of ${ctx.countyName} County` : (info.courtType || "");
  return { law: jsLaw(), role: ctx.activeRole || "Plaintiff", caseNumber: ctx.caseNo, court, judge: info.judge || "", stage: (caseData.joinSplit && caseData.joinSplit.ourStage) || "" };
};

/** Drafts the motion (or, with notice, the notice of related case); returns { title } or { error } */
window.draftJoinSplit = function draftJoinSplit({ notice = false } = {}) {
  const j = JoinSplit.state(caseData);
  if ((notice || j.kind === "consolidate") && !j.related.length) return { error: "Add the related case first." };
  const ctx = getDocumentContext();
  const chrome = courtDocumentChrome();
  const wrap = body => `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 2; padding: 20px;">${body}</div>`;
  const T = { consolidate: ["MOTION TO CONSOLIDATE", "Motion to consolidate"], sever: ["MOTION TO SEVER", "Motion to sever"], separate: ["MOTION FOR SEPARATE TRIALS", "Motion for separate trials"] };
  const [t, title] = notice ? ["NOTICE OF RELATED CASE", "Notice of related case"] : T[j.kind];
  const body = notice ? JoinSplit.relatedNoticeHtml(caseData, jsOpts()) : JoinSplit.motionHtml(caseData, jsOpts());
  createDraft(notice ? "notice" : "motion", title, wrap(`${chrome.courtHeader(ctx)}${chrome.caption(ctx, t)}${chrome.titleBlock(t)}${body}${chrome.signatureBlock(ctx)}${chrome.certificateOfService(ctx, t)}`));
  saveCaseState();
  return { title };
};

window.renderJoinSplit = function renderJoinSplit(wrap) {
  const j = JoinSplit.state(caseData), o = jsOpts();
  const area = (k, label, rows = 3) => `<label class="js-block">${jsEsc(label)} (one per line) <textarea class="field-input" rows="${rows}" data-js="${k}">${jsEsc(j[k].join("\n"))}</textarea></label>`;
  const stageSel = (attr, val, label) => `<label>${jsEsc(label)} <select class="field-input" ${attr}><option value=""></option>${JoinSplit.STAGES.map(s => `<option${val === s ? " selected" : ""}>${jsEsc(s)}</option>`).join("")}</select></label>`;
  wrap.innerHTML = `
    <p class="field-hint">Related cases can be combined so the same facts are decided once. A party or claim that doesn't belong can be split off, and some issues can be tried separately.</p>
    <fieldset class="js-kind"><legend>What do you want?</legend>${Object.entries(JoinSplit.KINDS).map(([k, v]) => `<label><input type="radio" name="js-kind" value="${k}"${j.kind === k ? " checked" : ""}> ${jsEsc(v)}</label>`).join("")}</fieldset>
    ${j.kind === "consolidate" ? `
      <div class="js-fields">${stageSel('data-js="ourStage"', j.ourStage || "", "This case's stage")}</div>
      <h4>Related cases</h4>
      <ul class="js-related">${j.related.map((r, i) => `<li><strong>${jsEsc(r.caption || r.caseNumber)}</strong> <span class="muted">${[r.caseNumber && `No. ${r.caseNumber}`, r.court, r.judge, r.stage].filter(Boolean).map(jsEsc).join(" · ")}</span> <button type="button" class="btn btn-sm" data-js-remove="${i}" aria-label="Remove related case ${i + 1}">Remove</button></li>`).join("")}</ul>
      <div class="js-add">
        <input class="field-input" data-js-new="caption" placeholder="Caption (Doe v. Acme)" aria-label="Caption">
        <input class="field-input" data-js-new="caseNumber" placeholder="Case number" aria-label="Case number">
        <input class="field-input" data-js-new="court" placeholder="Court" aria-label="Court">
        <input class="field-input" data-js-new="judge" placeholder="Judge" aria-label="Judge">
        <select class="field-input" data-js-new="stage" aria-label="Stage"><option value="">Stage</option>${JoinSplit.STAGES.map(s => `<option>${jsEsc(s)}</option>`).join("")}</select>
        <button type="button" class="btn" data-js-add>Add related case</button>
      </div>
      ${area("common", "Questions of fact or law the cases share")}
      ${area("reasons", "Other reasons, if any", 2)}` : j.kind === "sever" ? `
      <label class="js-block">Party or claim to split off <input class="field-input" data-js="target" value="${jsEsc(j.target || "")}"></label>
      ${area("reasons", "Why it doesn't belong")}` : `
      ${area("issues", "Issues or claims to try separately, in order")}
      ${area("reasons", "Why")}`}
    <details class="js-factors"><summary>What courts weigh</summary><ul>${JoinSplit.FACTORS[j.kind].map(f => `<li>${jsEsc(f)}</li>`).join("")}</ul></details>
    ${JoinSplit.warnings(caseData, o).map(w => `<p class="field-hint js-warn">${jsEsc(w)}</p>`).join("")}
    <div class="js-actions"><button type="button" class="btn btn-primary" data-js-draft>Draft the motion</button>${j.related.length ? `<button type="button" class="btn" data-js-notice>Draft notice of related case</button>` : ""}</div>
    <p class="field-hint">Check your court's rules. Drafts only; this is information, not legal advice.</p>`;
};

window.openJoinSplit = async function openJoinSplit() {
  const wrap = document.createElement("div");
  wrap.className = "join-split";
  const draw = () => renderJoinSplit(wrap);
  draw();
  wrap.addEventListener("change", ev => {
    const t = ev.target;
    if (t.name === "js-kind") JoinSplit.set(caseData, { kind: t.value });
    else if (t.dataset.js === "ourStage") JoinSplit.state(caseData).ourStage = JoinSplit.STAGES.includes(t.value) ? t.value : "";
    else if (t.dataset.js) JoinSplit.set(caseData, { [t.dataset.js]: t.value });
    else return;
    saveCaseState();
    draw();
  });
  wrap.addEventListener("click", ev => {
    const btn = ev.target.closest("button");
    if (!btn) return;
    if (btn.hasAttribute("data-js-add")) {
      const r = Object.fromEntries([...wrap.querySelectorAll("[data-js-new]")].map(el => [el.dataset.jsNew, el.value]));
      const out = JoinSplit.addRelated(caseData, r);
      if (out.error) { notify(out.error, "error"); return; }
    } else if (btn.dataset.jsRemove != null) {
      JoinSplit.state(caseData).related.splice(Number(btn.dataset.jsRemove), 1);
    } else if (btn.hasAttribute("data-js-draft") || btn.hasAttribute("data-js-notice")) {
      const out = draftJoinSplit({ notice: btn.hasAttribute("data-js-notice") });
      notify(out.error || `Drafted the ${out.title.toLowerCase()}.`, out.error ? "error" : "success");
      return;
    } else return;
    saveCaseState();
    draw();
  });
  await openDialog({ title: "Join or split cases", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
