// Function Module: Verdict form builder (#695). Trial → Verdict form: choose general, with written questions, or special;
// damages per claim or in total; fault percentages and the punitive finding; preview the questions and draft the form.
window.vfEsc = function vfEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };
window.vfNames = function vfNames() { const ctx = getDocumentContext(); return { PLAINTIFF: ctx.plaintiff || "Plaintiff", DEFENDANT: ctx.defendant || "Defendant" }; };

/** Drafts the proposed verdict form; returns { title } or { error } */
window.draftVerdictForm = function draftVerdictForm() {
  if (!(caseData.counts || []).filter(Boolean).length) return { error: "Add the claims (counts) first." };
  const ctx = getDocumentContext(), chrome = courtDocumentChrome(), t = "VERDICT FORM";
  const body = VerdictForm.html(caseData, { names: vfNames() });
  createDraft("verdict-form", "Verdict Form", `<div data-template="verdict-form" style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.6; padding: 20px;">${chrome.courtHeader(ctx)}${chrome.caption(ctx, t)}${chrome.titleBlock(t)}${body}</div>`);
  saveCaseState();
  return { title: "Verdict Form" };
};

window.renderVerdictFormBuilder = function renderVerdictFormBuilder(wrap) {
  const V = VerdictForm, v = V.state(caseData), qs = V.build(caseData, { names: vfNames() });
  const radios = (name, map, cur) => Object.entries(map).map(([k, d]) => `<label><input type="radio" name="vf-${name}" value="${k}"${cur === k ? " checked" : ""}> ${vfEsc(d)}</label>`).join("");
  const check = (k, label) => `<label class="vf-check"><input type="checkbox" data-vf="${k}"${v[k] ? " checked" : ""}> ${vfEsc(label)}</label>`;
  const ans = q => q.answer === "party" ? q.parties.map(p => `For ${p}`).join(" / ") : q.answer === "yesno" ? "Yes / No" : q.answer === "percent" ? `% for ${q.lines.join(", ")}` : q.answer === "lines" ? `$ for ${q.lines.join(", ")}` : "$";
  wrap.innerHTML = `
    <p class="field-hint">Before trial each side proposes the verdict form the jury fills in. It's built from your claims, their elements and the damages table.</p>
    <fieldset class="vf-group"><legend>Kind of form</legend>${radios("kind", V.KINDS, v.kind)}</fieldset>
    ${v.kind === "questions" ? `<label class="vf-block">Key fact questions, one per line <textarea class="field-input" rows="3" data-vf="keyFacts">${vfEsc(v.keyFacts.join("\n"))}</textarea></label>` : ""}
    <fieldset class="vf-group"><legend>Damages</legend>${radios("damagesBy", V.DAMAGES_BY, v.damagesBy)}</fieldset>
    <div class="vf-checks">${check("counterclaims", "Include counterclaims")}${check("fault", "Ask the jury to divide fault by percentage")}${check("punitive", "Ask whether punitive damages are warranted")}</div>
    ${v.fault ? `<label class="vf-block">Who the jury may assign fault to, one per line <textarea class="field-input" rows="3" data-vf="faultParties" placeholder="${vfEsc(Object.values(vfNames()).join("\n"))}">${vfEsc(v.faultParties.join("\n"))}</textarea></label>` : ""}
    <h4>Questions (${qs.length})</h4>
    <ol class="vf-preview">${qs.map(q => `<li value="${q.n}">${vfEsc(q.text)} <span class="muted">${vfEsc(ans(q))}</span></li>`).join("")}</ol>
    ${V.warnings(caseData).map(w => `<p class="field-hint vf-warn">${vfEsc(w)}</p>`).join("")}
    <div class="vf-actions"><button type="button" class="btn btn-primary" data-vf-draft>Draft the verdict form</button></div>
    <p class="field-hint">Check your court's pattern forms and rules. Drafts only; this is information, not legal advice.</p>`;
};

window.openVerdictForm = async function openVerdictForm() {
  const wrap = document.createElement("div");
  wrap.className = "verdict-form-builder";
  const draw = () => renderVerdictFormBuilder(wrap);
  draw();
  wrap.addEventListener("change", ev => {
    const t = ev.target, m = /^vf-(kind|damagesBy)$/.exec(t.name || "");
    if (m) VerdictForm.set(caseData, { [m[1]]: t.value });
    else if (t.dataset.vf) VerdictForm.set(caseData, { [t.dataset.vf]: t.type === "checkbox" ? t.checked : t.value });
    else return;
    saveCaseState();
    draw();
  });
  wrap.addEventListener("click", ev => {
    if (!ev.target.closest("[data-vf-draft]")) return;
    const out = draftVerdictForm();
    notify(out.error || "Drafted the verdict form.", out.error ? "error" : "success");
  });
  await openDialog({ title: "Verdict form", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
