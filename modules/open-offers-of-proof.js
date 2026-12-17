// Function Module: Preserve the record (#733). Trial → Preserve the record (also from Live trial): every objection
// ruling and excluded exhibit with what it still needs, and the offers of proof: the blocked question or exhibit,
// what it would have shown, why it matters and why it's admissible, a script to say it and a written proffer.
window.opEsc = function opEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };
window.opOpts = function opOpts() {
  const ctx = getDocumentContext();
  return { law: String((caseData.caseInfo && caseData.caseInfo.jurisdiction) || "US"), party: ctx.activeRole || "Plaintiff", name: ctx.activeParty || "[Name]" };
};
window.opCurrent = null;

window.draftOfferOfProof = function draftOfferOfProof(id) {
  const o = OffersOfProof.find(caseData, id);
  if (!o) return null;
  const ctx = getDocumentContext(), chrome = courtDocumentChrome();
  const wrap = b => `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 2; padding: 20px;">${b}</div>`;
  const title = `Offer of proof${o.exhibit ? `: Exhibit ${o.exhibit}` : o.witness ? `: ${People.list(caseData).find(p => p.id === o.witness)?.name || ""}` : ""}`;
  const draft = createDraft("motion", title, wrap(`${chrome.courtHeader(ctx)}${chrome.caption(ctx, "OFFER OF PROOF")}${chrome.titleBlock("OFFER OF PROOF")}${OffersOfProof.proffHtml(caseData, id, opOpts())}${chrome.signatureBlock(ctx)}${chrome.certificateOfService(ctx, "OFFER OF PROOF")}`));
  saveCaseState();
  return { title, id: draft && draft.id };
};

window.renderOffersOfProof = function renderOffersOfProof(wrap) {
  const P = OffersOfProof, e = opEsc, rows = P.review(caseData), offers = P.state(caseData), o = opOpts();
  if (!offers.some(x => x.id === opCurrent)) opCurrent = null;
  const ws = LiveTrial.witnesses(caseData);
  const nameOf = id => (People.list(caseData).find(p => p.id === id) || {}).name || "";
  const rowHtml = r => `<li class="op-row op-${e(r.status)}">
      <span class="op-chip">${e(P.STATUS[r.status])}</span>
      <span class="op-text">${r.day ? `<time>${e(r.day)}</time> ` : ""}${r.witness ? `<strong>${e(nameOf(r.witness))}</strong> ` : ""}${e(r.text)}<span class="field-hint">${e(r.advice)}</span></span>
      ${r.status === "needs-proffer" || r.status === "proffered" ? `<button type="button" class="btn btn-small" data-op-start="${e(r.source)}">${r.offerId ? "Open offer" : "Make an offer of proof"}</button>` : ""}
    </li>`;
  const cur = opCurrent && P.find(caseData, opCurrent);
  const field = (k, label, ph, area) => area
    ? `<label>${label} <textarea class="field-input" data-op="${k}" placeholder="${e(ph)}">${e(cur[k])}</textarea></label>`
    : `<label>${label} <input class="field-input" data-op="${k}" value="${e(cur[k])}" placeholder="${e(ph)}"></label>`;
  const editor = cur ? `<div class="op-editor">
      <h4>Offer of proof ${e(cur.id)}</h4>
      <div class="op-fields">
        <label>What was kept out <select class="field-input" data-op="kind">${Object.entries(P.KINDS).map(([k, t]) => `<option value="${k}"${cur.kind === k ? " selected" : ""}>${e(t)}</option>`).join("")}</select></label>
        <label>Witness <select class="field-input" data-op="witness"><option value="">(none)</option>${ws.map(p => `<option value="${e(p.id)}"${cur.witness === p.id ? " selected" : ""}>${e(p.name)}</option>`).join("")}</select></label>
        ${cur.kind === "exhibit" ? field("exhibit", "Exhibit", "e.g. P-7") : field("question", "The question that was blocked", "e.g. What did the manager tell you after the fall?", true)}
        ${field("answer", cur.kind === "exhibit" ? "What it shows" : "What the witness would have said", "Be specific: the substance of the answer", true)}
        ${field("relevance", "Why it matters (the issue it goes to)", "e.g. notice of the wet floor before the fall", true)}
        ${field("admissible", "Why it's admissible (answer their objection)", "e.g. a party's own statement, not hearsay (FRE 801(d)(2))", true)}
        <label>Made on <input type="date" class="field-input" data-op="madeOn" value="${e(cur.madeOn)}"></label>
        <label>How <select class="field-input" data-op="how"><option value="">Not yet</option>${Object.entries(P.HOW).map(([k, t]) => `<option value="${k}"${cur.how === k ? " selected" : ""}>${e(t)}</option>`).join("")}</select></label>
      </div>
      <h4>Say it (outside the jury's hearing)</h4>
      <pre class="op-script">${e(P.scriptText(caseData, cur.id))}</pre>
      <div class="op-warn">${P.warnings(caseData, cur.id).map(t => `<p>${e(t)}</p>`).join("")}</div>
      <div class="op-actions"><button type="button" class="btn btn-primary" data-op-draft>Draft the written offer</button><button type="button" class="btn btn-small" data-op-copy>Copy the script</button><button type="button" class="btn btn-small" data-op-remove>Remove</button></div>
    </div>` : "";
  wrap.innerHTML = `
    <p class="field-hint">To appeal a ruling at trial, the record has to show it: an objection that gave the ground and got a ruling, and when your evidence was kept out, an offer of proof showing what it was (${e(P.rule(o.law))}).</p>
    ${rows.length ? `<ul class="op-rows">${rows.map(rowHtml).join("")}</ul>` : `<p class="field-hint">No objections or excluded exhibits logged yet. Log them in Live trial as they happen.</p>`}
    ${offers.length ? `<div class="op-list">${offers.map(x => `<button type="button" class="btn btn-small${x.id === opCurrent ? " btn-primary" : ""}" data-op-pick="${e(x.id)}">${e(x.id)}${x.exhibit ? ` ${e(x.exhibit)}` : x.witness ? ` ${e(nameOf(x.witness))}` : ""}</button>`).join("")}</div>` : ""}
    <button type="button" class="btn btn-small" data-op-new>New offer of proof</button>
    ${editor}`;
};

window.openOffersOfProof = async function openOffersOfProof() {
  const wrap = document.createElement("div");
  wrap.className = "offers-of-proof";
  const draw = () => renderOffersOfProof(wrap);
  draw();
  wrap.addEventListener("change", ev => {
    const t = ev.target;
    if (!t.dataset.op || !opCurrent) return;
    OffersOfProof.edit(caseData, opCurrent, { [t.dataset.op]: t.value });
    saveCaseState();
    draw();
  });
  wrap.addEventListener("click", ev => {
    const btn = ev.target.closest("button");
    if (!btn) return;
    if (btn.dataset.opStart) { const r = OffersOfProof.startFrom(caseData, btn.dataset.opStart); if (r.error) return notify(r.error, "error"); opCurrent = r.offer.id; saveCaseState(); }
    else if (btn.dataset.opPick) opCurrent = btn.dataset.opPick;
    else if (btn.hasAttribute("data-op-new")) { opCurrent = OffersOfProof.add(caseData, {}).offer.id; saveCaseState(); }
    else if (btn.hasAttribute("data-op-remove")) { OffersOfProof.remove(caseData, opCurrent); opCurrent = null; saveCaseState(); }
    else if (btn.hasAttribute("data-op-copy")) { navigator.clipboard?.writeText(OffersOfProof.scriptText(caseData, opCurrent)).then(() => notify("Copied the script.", "success"), () => {}); return; }
    else if (btn.hasAttribute("data-op-draft")) { const r = draftOfferOfProof(opCurrent); if (r) notify(`Drafted: ${r.title}.`, "success"); return; }
    else return;
    draw();
  });
  await openDialog({ title: "Preserve the record", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
