// Spoliation (#521): what happened to each item the other side was asked to keep, and the motion or jury
// instruction when evidence is gone. The logic is in spoliation.js; the letters are in preservation-letters.js.
const spEsc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

window.spoliationLaw = function spoliationLaw() {
  try { return Jurisdictions.forCase(caseData).id === "GA" ? "GA" : "US"; } catch { return "US"; }
};

window.markSpoliationItem = function markSpoliationItem(key, fields) {
  const out = Spoliation.mark(caseData, key, fields);
  if (!out.error) saveCaseState();
  return out;
};

/** Drafts the motion for spoliation sanctions, or the proposed jury instruction (kind "instruction") */
window.draftSpoliationMotion = function draftSpoliationMotion({ kind = "motion", remedies, intent = "" } = {}) {
  if (remedies) Spoliation.setRemedies(caseData, remedies);
  if (!Spoliation.gone(caseData).length) return { error: "No item is marked as never produced or lost." };
  const law = spoliationLaw();
  const ctx = getDocumentContext();
  const other = ctx.isDefense ? ctx.plaintiff : ctx.defendant;
  const chrome = courtDocumentChrome();
  const title = kind === "instruction" ? "PROPOSED JURY INSTRUCTION ON FAILURE TO PRESERVE EVIDENCE" : "MOTION FOR SPOLIATION SANCTIONS";
  const body = kind === "instruction" ? Spoliation.instructionHtml(caseData, { law, party: other || "the opposing party" })
    : Spoliation.motionBody(caseData, { law, filer: ctx.activeParty || "The movant", other: other || "the opposing party", intent });
  createDraft(kind === "instruction" ? "spoliation-instruction" : "spoliation-motion", kind === "instruction" ? "Proposed Spoliation Instruction" : "Motion for Spoliation Sanctions",
    `<div data-template="spoliation" style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.6; padding: 20px;">
      ${chrome.courtHeader(ctx)}${chrome.caption(ctx, title)}${chrome.titleBlock(title)}${body}${chrome.signatureBlock(ctx)}</div>`);
  saveCaseState();
  return { draft: caseData.drafts[0], gaps: Spoliation.gaps(caseData, law) };
};

window.openSpoliation = function openSpoliation() {
  const S = Spoliation;
  const wrap = document.createElement("div");
  wrap.className = "spol";
  const draw = () => {
    const law = spoliationLaw();
    const list = S.items(caseData);
    const rem = S.chosen(caseData);
    const gaps = S.gaps(caseData, law);
    wrap.innerHTML = `<p class="field-hint">${spEsc(S.lawOf(law).explain)}</p>
      ${list.length ? `<ol class="spol-list">${list.map(i => `<li class="spol-item" data-key="${spEsc(i.key)}">
        <div class="spol-head"><strong>${spEsc(i.item)}</strong> <span class="field-hint">asked of ${spEsc(i.recipient)} ${spEsc(i.sentOn)} (${spEsc(i.letter)})</span></div>
        <div class="spol-row">
          <label>What happened <select class="field-input" name="state">${Object.entries(S.STATES).map(([k, t]) => `<option value="${k}"${k === i.state ? " selected" : ""}>${spEsc(t)}</option>`).join("")}</select></label>
          ${i.state === "lost" ? `<label>Lost on <input type="date" class="field-input" name="lostOn" value="${spEsc(i.lostOn)}"></label>
          <label>How <input class="field-input" name="how" value="${spEsc(i.how)}" placeholder="Recorded over after 30 days"></label>` : ""}
        </div>
        ${i.state === "lost" || i.state === "missing" ? `<div class="spol-row">
          <label>Where that is shown <input class="field-input" name="source" value="${spEsc(i.source)}" placeholder="Resp. to Req. for Produc. No. 4"></label>
          <label>What it would have shown <input class="field-input" name="prejudice" value="${spEsc(i.prejudice)}"></label></div>` : ""}
      </li>`).join("")}</ol>` : `<p class="muted">No preservation letters have been sent yet. Send one first (Preservation letters); a written request is the best proof they knew to keep the evidence.</p>
        <button type="button" class="btn spol-letters">Preservation letters</button>`}
      ${S.gone(caseData).length ? `<fieldset class="spol-remedies"><legend>Ask the court for</legend>${Object.entries(S.REMEDIES).map(([k, t]) => `<label><input type="checkbox" name="remedy" value="${k}"${rem.includes(k) ? " checked" : ""}> ${spEsc(t)}</label>`).join("")}</fieldset>
        <label class="spol-intent">What shows they meant to get rid of it (if anything) <textarea class="field-input" name="intent" rows="2"></textarea></label>
        ${gaps.length ? `<ul class="spol-gaps">${gaps.map(g => `<li>${spEsc(g)}</li>`).join("")}</ul>` : ""}
        <div class="spol-actions"><button type="button" class="btn btn-primary spol-motion">Draft the motion</button>
          <button type="button" class="btn spol-instruction">Draft the jury instruction</button></div>` : ""}
      <p class="field-hint">This is information, not legal advice. Spoliation motions are serious; the court will want proof of each step.</p>`;
  };
  wrap.addEventListener("change", ev => {
    const li = ev.target.closest(".spol-item");
    if (li && ev.target.name) {
      markSpoliationItem(li.dataset.key, { [ev.target.name]: ev.target.value });
      draw();
    } else if (ev.target.name === "remedy") {
      S.setRemedies(caseData, [...wrap.querySelectorAll("[name=remedy]:checked")].map(x => x.value));
      saveCaseState(); draw();
    }
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.matches(".spol-letters")) { wrap.closest("dialog")?.close(); return openPreservationLetters(); }
    if (b.matches(".spol-motion, .spol-instruction")) {
      const out = draftSpoliationMotion({ kind: b.matches(".spol-instruction") ? "instruction" : "motion", intent: wrap.querySelector("[name=intent]")?.value || "" });
      if (out.error) return notify(out.error, "error");
      wrap.closest("dialog")?.close();
      notify(out.gaps.length ? `Drafted. ${out.gaps.length} thing${out.gaps.length === 1 ? "" : "s"} to fill in before filing (see Spoliation).` : "Drafted.", "success");
    }
  });
  draw();
  openDialog({ title: "Lost evidence (spoliation)", content: withRuleSourceNote(wrap), actions: [{ label: "Close", value: "close" }] });
};
