// Function Module: Arbitration clause (#680). Case → Arbitration clause: paste the clause, see what its words show
// (delegation, carve-outs, class waiver, opt-out), check waiver by litigating first, and draft a motion to compel and
// stay, or an opposition.
window.arEsc = function arEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };
window.arLaw = function arLaw() { return String((caseData.caseInfo && caseData.caseInfo.jurisdiction) || "US"); };

/** Drafts the motion or the opposition; returns { title } or { error } */
window.draftArbitration = function draftArbitration() {
  const a = Arbitration.state(caseData);
  if (!a.clause) return { error: "Paste the clause first." };
  if (a.side === "oppose" && !a.grounds.length) return { error: "Pick the grounds for opposing first." };
  const ctx = getDocumentContext();
  const chrome = courtDocumentChrome();
  const wrap = body => `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 2; padding: 20px;">${body}</div>`;
  const compel = a.side === "compel";
  const t = compel ? "MOTION TO COMPEL ARBITRATION AND STAY PROCEEDINGS" : "RESPONSE IN OPPOSITION TO MOTION TO COMPEL ARBITRATION";
  const title = compel ? "Motion to compel arbitration" : "Opposition to motion to compel arbitration";
  createDraft(compel ? "motion" : "response", title, wrap(`${chrome.courtHeader(ctx)}${chrome.caption(ctx, t)}${chrome.titleBlock(t)}${Arbitration.motionHtml(caseData, { law: arLaw(), role: ctx.activeRole || "Plaintiff", other: ctx.opposingRole })}${chrome.signatureBlock(ctx)}${chrome.certificateOfService(ctx, t)}`));
  saveCaseState();
  return { title };
};

window.renderArbitration = function renderArbitration(wrap) {
  const a = Arbitration.state(caseData), law = arLaw(), found = Arbitration.readClause(a.clause), compel = a.side === "compel";
  wrap.innerHTML = `
    <p class="field-hint">Many contracts send disputes to arbitration instead of court. The side that wants arbitration asks the court to order it and pause the lawsuit; the other side can oppose. Either way, the clause's exact words matter.</p>
    <fieldset class="ar-side"><legend>Which are you doing?</legend>
      <label><input type="radio" name="ar-side" value="oppose"${!compel ? " checked" : ""}> Opposing arbitration (I want to stay in court)</label>
      <label><input type="radio" name="ar-side" value="compel"${compel ? " checked" : ""}> Asking the court to send the case to arbitration</label>
    </fieldset>
    <label class="ar-block">The arbitration clause, word for word <textarea class="field-input" rows="5" data-ar="clause">${arEsc(a.clause || "")}</textarea></label>
    <div class="ar-fields">
      <label>Where it comes from <input class="field-input" data-ar="source" value="${arEsc(a.source || "")}" placeholder="Contract name, section, page"></label>
      <label>How the other side ${compel ? "" : "says you "}agreed <select class="field-input" data-ar="agreed"><option value=""></option>${Object.entries(Arbitration.AGREED).map(([k, v]) => `<option value="${k}"${a.agreed === k ? " selected" : ""}>${arEsc(v)}</option>`).join("")}</select></label>
      <label>${compel ? "You" : "They"} first appeared in the case on <input class="field-input" type="date" data-ar="appearedOn" value="${arEsc(a.appearedOn || "")}"></label>
      <label>Arbitration first demanded on <input class="field-input" type="date" data-ar="demandedOn" value="${arEsc(a.demandedOn || "")}"></label>
    </div>
    ${found.length ? `<h4>What the clause says</h4><ul class="ar-found">${found.map(f => `<li><strong>${arEsc(f.label)}</strong><br><span class="muted">"…${arEsc(f.quote)}…"</span></li>`).join("")}</ul>` : ""}
    <fieldset class="ar-steps"><legend>Before asking for arbitration, the side that wants it…</legend>${Object.entries(Arbitration.STEPS).map(([k, v]) => `<label><input type="checkbox" data-ar-step="${k}"${a.steps.includes(k) ? " checked" : ""}> ${arEsc(v)}</label>`).join("")}</fieldset>
    ${!compel ? `<fieldset class="ar-grounds"><legend>Grounds for opposing</legend>${Object.entries(Arbitration.GROUNDS).map(([k, g]) => `<label><input type="checkbox" data-ar-ground="${k}"${a.grounds.includes(k) ? " checked" : ""}> ${arEsc(g.label)}</label>`).join("")}</fieldset>` : ""}
    ${Arbitration.warnings(caseData, { law }).map(w => `<p class="field-hint ar-warn">${arEsc(w)}</p>`).join("")}
    <div class="ar-actions"><button type="button" class="btn btn-primary" data-ar-draft>${compel ? "Draft motion to compel" : "Draft opposition"}</button></div>
    <p class="field-hint">Check your court's rules. Drafts only; this is information, not legal advice.</p>`;
};

window.openArbitration = async function openArbitration() {
  const wrap = document.createElement("div");
  wrap.className = "arbitration";
  const draw = () => renderArbitration(wrap);
  draw();
  wrap.addEventListener("change", ev => {
    const t = ev.target, a = Arbitration.state(caseData);
    if (t.name === "ar-side") Arbitration.set(caseData, { side: t.value });
    else if (t.dataset.arStep) Arbitration.set(caseData, { steps: t.checked ? [...a.steps, t.dataset.arStep] : a.steps.filter(s => s !== t.dataset.arStep) });
    else if (t.dataset.arGround) Arbitration.set(caseData, { grounds: t.checked ? [...a.grounds, t.dataset.arGround] : a.grounds.filter(s => s !== t.dataset.arGround) });
    else if (t.dataset.ar) Arbitration.set(caseData, { [t.dataset.ar]: t.value });
    else return;
    saveCaseState();
    draw();
  });
  wrap.addEventListener("click", ev => {
    if (!ev.target.closest("[data-ar-draft]")) return;
    const out = draftArbitration();
    notify(out.error || `Drafted the ${out.title.toLowerCase()}.`, out.error ? "error" : "success");
  });
  await openDialog({ title: "Arbitration clause", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
