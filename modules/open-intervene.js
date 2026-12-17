// Function Module: Join the case from outside (#684). Case → Ask to join a case: someone not yet a party asks to
// intervene, as of right or by permission; the elements, timeliness warnings, and the motion with the proposed pleading.
window.ivEsc = function ivEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };
window.ivLaw = function ivLaw() { return String((caseData.caseInfo && caseData.caseInfo.jurisdiction) || "US"); };

/** Drafts the motion to intervene, with the proposed pleading as an exhibit; returns { title } or { error } */
window.draftIntervention = function draftIntervention() {
  const v = Intervene.state(caseData);
  if (!v.movant) return { error: "Name who is asking to join first." };
  const ctx = getDocumentContext();
  const chrome = courtDocumentChrome();
  const t = "MOTION TO INTERVENE";
  const wrap = body => `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 2; padding: 20px;">${body}</div>`;
  const attached = v.pleading ? `<div style="page-break-before: always;"><p style="text-align: center; margin: 0;"><strong>EXHIBIT A: PROPOSED PLEADING IN INTERVENTION</strong></p>${v.pleading.split(/\n+/).map(l => `<p style="margin: 0;">${ivEsc(l)}</p>`).join("")}</div>` : "";
  createDraft("motion", "Motion to intervene", wrap(`${chrome.courtHeader(ctx)}${chrome.caption(ctx, t)}${chrome.titleBlock(t)}${Intervene.motionHtml(caseData, { law: ivLaw() })}${chrome.signatureBlock(ctx)}${chrome.certificateOfService(ctx, t)}${attached}`));
  saveCaseState();
  return { title: "Motion to intervene" };
};

window.renderIntervene = function renderIntervene(wrap) {
  const v = Intervene.state(caseData);
  const area = (k, label, rows = 3) => `<label class="iv-block">${ivEsc(label)} <textarea class="field-input" rows="${rows}" data-iv="${k}">${ivEsc(v[k] || "")}</textarea></label>`;
  const right = v.kind !== "permission", perm = v.kind !== "right";
  wrap.innerHTML = `
    <p class="field-hint">Someone who isn't a party can ask the court to join a case that affects them: as of right when their interest is at stake and no party protects it, or by permission when they share a question with the case. Ask promptly.</p>
    <fieldset class="iv-kind"><legend>On what basis?</legend>${Object.entries(Intervene.KINDS).map(([k, d]) => `<label><input type="radio" name="iv-kind" value="${k}"${v.kind === k ? " checked" : ""}> ${ivEsc(d)}</label>`).join("")}</fieldset>
    <div class="iv-fields">
      <label>Who is asking to join <input class="field-input" data-iv="movant" value="${ivEsc(v.movant || "")}"></label>
      <label>Learned of the case on <input type="date" class="field-input" data-iv="learnedOn" value="${ivEsc(v.learnedOn || "")}"></label>
      <label>Stage of the case <select class="field-input" data-iv="stage"><option value=""></option>${Intervene.STAGES.map(s => `<option${v.stage === s ? " selected" : ""}>${ivEsc(s)}</option>`).join("")}</select></label>
      <label>Filing on <input type="date" class="field-input" data-iv="filedOn" value="${ivEsc(v.filedOn || "")}"></label>
    </div>
    ${right ? area("interest", "The interest at stake") + area("impairment", "How the case could harm it") + area("inadequacy", "Why no party protects it") : ""}
    ${perm ? area("common", "The question of law or fact you share with the case", 2) : ""}
    ${area("pleading", "Proposed pleading (complaint or answer in intervention)", 6)}
    ${Intervene.warnings(caseData, { law: ivLaw() }).map(w => `<p class="field-hint iv-warn">${ivEsc(w)}</p>`).join("")}
    <div class="iv-actions"><button type="button" class="btn btn-primary" data-iv-draft>Draft the motion</button></div>
    <p class="field-hint">Check your court's rules. Drafts only; this is information, not legal advice.</p>`;
};

window.openIntervene = async function openIntervene() {
  const wrap = document.createElement("div");
  wrap.className = "intervene";
  const draw = () => renderIntervene(wrap);
  draw();
  wrap.addEventListener("change", ev => {
    const t = ev.target;
    if (t.name === "iv-kind") Intervene.set(caseData, { kind: t.value });
    else if (t.dataset.iv) Intervene.set(caseData, { [t.dataset.iv]: t.value });
    else return;
    saveCaseState();
    draw();
  });
  wrap.addEventListener("click", ev => {
    if (!ev.target.closest("[data-iv-draft]")) return;
    const out = draftIntervention();
    notify(out.error || "Drafted the motion to intervene.", out.error ? "error" : "success");
  });
  await openDialog({ title: "Ask to join a case", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
