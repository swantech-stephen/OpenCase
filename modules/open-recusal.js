// Function Module: Ask the judge to step aside (#669). Case → Ask the judge to step aside: grounds, facts with their
// sources, the deadline, warnings, and the motion with the affidavit and certificate of good faith.
window.rcEsc = function rcEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };
window.rcLaw = function rcLaw() { return String((caseData.caseInfo && caseData.caseInfo.jurisdiction) || "US"); };

/** Drafts the motion and the affidavit; returns { title } or { error } */
window.draftRecusal = function draftRecusal() {
  const r = Recusal.state(caseData);
  if (!r.grounds.length || !r.facts.length) return { error: "Pick a ground and list the facts first." };
  const ctx = getDocumentContext();
  const chrome = courtDocumentChrome();
  const wrap = body => `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 2; padding: 20px;">${body}</div>`;
  const t = "MOTION TO RECUSE";
  createDraft("motion-recuse", "Motion to recuse", wrap(`${chrome.courtHeader(ctx)}${chrome.caption(ctx, t)}${chrome.titleBlock(t)}${Recusal.motionHtml(caseData, { law: rcLaw(), role: ctx.activeRole || "Plaintiff" })}${chrome.signatureBlock(ctx)}${chrome.certificateOfService(ctx, t)}`));
  const a = "AFFIDAVIT IN SUPPORT OF MOTION TO RECUSE";
  createDraft("affidavit", "Affidavit (recusal)", wrap(`${chrome.courtHeader(ctx)}${chrome.caption(ctx, a)}${chrome.titleBlock(a)}${Recusal.affidavitHtml(caseData, { law: rcLaw(), affiant: ctx.activeParty || "" })}`));
  saveCaseState();
  return { title: "Motion to recuse" };
};

window.renderRecusal = function renderRecusal(wrap) {
  const r = Recusal.state(caseData), law = rcLaw(), due = Recusal.dueOn(caseData, { law });
  const fmt = d => (d ? DiscoveryResponse.formatDate(d) || d : "");
  wrap.innerHTML = `
    <p class="field-hint">If there's a real reason to question the judge's impartiality, you can ask the judge to step aside. The motion needs specific facts, each with a source, sworn in an affidavit, and it must be filed promptly.</p>
    <div class="rc-fields">
      <label>Judge <input class="field-input" data-rc="judge" value="${rcEsc(r.judge || "")}"></label>
      <label>First learned the facts on <input class="field-input" type="date" data-rc="learnedOn" value="${rcEsc(r.learnedOn || "")}"></label>
      <label>Next hearing or trial <input class="field-input" type="date" data-rc="hearingOn" value="${rcEsc(r.hearingOn || "")}"></label>
      <label>Filed on <input class="field-input" type="date" data-rc="filedOn" value="${rcEsc(r.filedOn || "")}"></label>
    </div>
    ${due ? `<p class="rc-due">File by <strong>${rcEsc(fmt(due))}</strong> (${rcEsc(Recusal.RULES.GA.timing)}).</p>` : ""}
    <fieldset class="rc-grounds"><legend>Grounds</legend>${Object.entries(Recusal.GROUNDS).map(([k, g]) => `<label><input type="checkbox" data-rc-ground="${k}"${r.grounds.includes(k) ? " checked" : ""}> ${rcEsc(g.label)}</label>`).join("")}</fieldset>
    <h4>Facts</h4>
    <ol class="rc-facts">${r.facts.map((f, i) => `<li>${rcEsc(f.text)} <span class="muted">${f.source ? `Source: ${rcEsc(f.source)}` : "No source"}</span> <button type="button" class="btn btn-sm" data-rc-remove="${i}" aria-label="Remove fact ${i + 1}">Remove</button></li>`).join("")}</ol>
    <div class="rc-add"><input class="field-input" data-rc-fact placeholder="A specific fact" aria-label="A specific fact"><input class="field-input" data-rc-source placeholder="Where it comes from" aria-label="Source"><button type="button" class="btn" data-rc-add>Add fact</button></div>
    ${Recusal.warnings(caseData, { law }).map(w => `<p class="field-hint rc-warn">${rcEsc(w)}</p>`).join("")}
    <div class="rc-actions"><button type="button" class="btn btn-primary" data-rc-draft>Draft motion and affidavit</button></div>
    <p class="field-hint">Check your court's rules. Drafts only; this is information, not legal advice.</p>`;
};

window.openRecusal = async function openRecusal() {
  const wrap = document.createElement("div");
  wrap.className = "recusal";
  const draw = () => renderRecusal(wrap);
  draw();
  wrap.addEventListener("change", ev => {
    const r = Recusal.state(caseData);
    if (ev.target.dataset.rcGround) {
      const g = ev.target.dataset.rcGround;
      Recusal.set(caseData, { grounds: ev.target.checked ? [...r.grounds, g] : r.grounds.filter(x => x !== g) });
    } else if (ev.target.dataset.rc) Recusal.set(caseData, { [ev.target.dataset.rc]: ev.target.value });
    else return;
    saveCaseState();
    draw();
  });
  wrap.addEventListener("click", ev => {
    const btn = ev.target.closest("button");
    if (!btn) return;
    if (btn.hasAttribute("data-rc-add")) {
      const out = Recusal.addFact(caseData, wrap.querySelector("[data-rc-fact]").value, wrap.querySelector("[data-rc-source]").value);
      if (out.error) { notify(out.error, "error"); return; }
    } else if (btn.dataset.rcRemove != null) {
      Recusal.state(caseData).facts.splice(Number(btn.dataset.rcRemove), 1);
    } else if (btn.hasAttribute("data-rc-draft")) {
      const out = draftRecusal();
      notify(out.error || "Drafted the motion to recuse and the affidavit.", out.error ? "error" : "success");
      return;
    } else return;
    saveCaseState();
    draw();
  });
  await openDialog({ title: "Ask the judge to step aside", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
