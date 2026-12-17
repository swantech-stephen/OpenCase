// Function Module: More definite statement (#691). Case → Too vague to answer: list the paragraphs that can't be
// answered and why, see the timing warnings, and draft the motion. The answer deadline after the ruling is on Deadlines.
window.mdEsc = function mdEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };
window.mdOpts = function mdOpts() {
  const ctx = getDocumentContext();
  const answer = (DeadlineRules.list(caseData) || []).find(e => e.id === "answer" && !e.done);
  return { law: String((caseData.caseInfo && caseData.caseInfo.jurisdiction) || "US"), movant: ctx.activeRole || "Defendant", opposing: ctx.opposingRole || "Plaintiff", answerDue: (answer && answer.due) || "" };
};

/** Drafts the motion; returns { title } or { error } */
window.draftMoreDefinite = function draftMoreDefinite() {
  if (!MoreDefinite.state(caseData).paragraphs.length) return { error: "List at least one unclear paragraph first." };
  const ctx = getDocumentContext(), chrome = courtDocumentChrome(), t = "MOTION FOR A MORE DEFINITE STATEMENT";
  const wrap = body => `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 2; padding: 20px;">${body}</div>`;
  createDraft("motion", "Motion for a more definite statement", wrap(`${chrome.courtHeader(ctx)}${chrome.caption(ctx, t)}${chrome.titleBlock(t)}${MoreDefinite.motionHtml(caseData, mdOpts())}${chrome.signatureBlock(ctx)}${chrome.certificateOfService(ctx, t)}`));
  saveCaseState();
  return { title: "Motion for a more definite statement" };
};

window.renderMoreDefinite = function renderMoreDefinite(wrap) {
  const M = MoreDefinite, v = M.state(caseData);
  const date = (k, label) => `<label>${mdEsc(label)} <input type="date" class="field-input" data-md="${k}" value="${mdEsc(v[k] || "")}"></label>`;
  wrap.innerHTML = `
    <p class="field-hint">If a complaint or counterclaim is so vague you can't tell what you're accused of, you can ask the court to make the other side clarify it before you answer.</p>
    <label class="md-block">Which pleading <select class="field-input" data-md="pleading">${Object.entries(M.PLEADINGS).map(([k, d]) => `<option value="${k}"${v.pleading === k ? " selected" : ""}>${mdEsc(d)}</option>`).join("")}</select></label>
    <h4>Paragraphs you can't answer</h4>
    <ol class="md-paras">${v.paragraphs.map((x, i) => `<li>¶ ${mdEsc(x.para)}: ${mdEsc(M.PROBLEMS[x.problem])}${x.detail ? ` <span class="muted">(${mdEsc(x.detail)})</span>` : ""} <button type="button" class="btn btn-sm" data-md-remove="${i}" aria-label="Remove paragraph ${mdEsc(x.para)}">Remove</button></li>`).join("")}</ol>
    <div class="md-add">
      <input class="field-input" data-md-new="para" placeholder="¶ number" aria-label="Paragraph number">
      <select class="field-input" data-md-new="problem" aria-label="What's unclear"><option value="">What's unclear?</option>${Object.entries(M.PROBLEMS).map(([k, d]) => `<option value="${k}">${mdEsc(d)}</option>`).join("")}</select>
      <input class="field-input" data-md-new="detail" placeholder="Details (optional)" aria-label="Details">
      <button type="button" class="btn" data-md-add>Add</button>
    </div>
    <div class="md-fields">${date("filedOn", "Motion filed on")}
      <label>Ruling <select class="field-input" data-md="ruling"><option value="">Not yet</option><option value="granted"${v.ruling === "granted" ? " selected" : ""}>Granted</option><option value="denied"${v.ruling === "denied" ? " selected" : ""}>Denied</option></select></label>
      ${v.ruling ? date("ruledOn", "Ruled on") : ""}${v.ruling === "granted" ? date("statementServedOn", "Clearer pleading served on") : ""}</div>
    ${M.warnings(caseData, mdOpts()).map(w => `<p class="field-hint md-warn">${mdEsc(w)}</p>`).join("")}
    <div class="md-actions"><button type="button" class="btn btn-primary" data-md-draft>Draft the motion</button></div>
    <p class="field-hint">Check your court's rules. Drafts only; this is information, not legal advice.</p>`;
};

window.openMoreDefinite = async function openMoreDefinite() {
  const wrap = document.createElement("div");
  wrap.className = "more-definite";
  const draw = () => renderMoreDefinite(wrap);
  draw();
  wrap.addEventListener("change", ev => {
    const t = ev.target;
    if (!t.dataset.md) return;
    MoreDefinite.set(caseData, { [t.dataset.md]: t.value });
    saveCaseState();
    draw();
  });
  wrap.addEventListener("click", ev => {
    const btn = ev.target.closest("button");
    if (!btn) return;
    if (btn.hasAttribute("data-md-add")) {
      const out = MoreDefinite.addParagraph(caseData, Object.fromEntries([...wrap.querySelectorAll("[data-md-new]")].map(el => [el.dataset.mdNew, el.value])));
      if (out.error) { notify(out.error, "error"); return; }
    } else if (btn.dataset.mdRemove != null) {
      MoreDefinite.state(caseData).paragraphs.splice(Number(btn.dataset.mdRemove), 1);
    } else if (btn.hasAttribute("data-md-draft")) {
      const out = draftMoreDefinite();
      notify(out.error || "Drafted the motion for a more definite statement.", out.error ? "error" : "success");
      return;
    } else return;
    saveCaseState();
    draw();
  });
  await openDialog({ title: "Too vague to answer", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
