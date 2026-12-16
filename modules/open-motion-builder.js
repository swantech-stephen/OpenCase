// Function Module: draftMotion, openMotionBuilder (issue #270)
// Motions & trial → Motion builder: pick a motion (to compel, to dismiss, in limine, summary judgment) and the AI
// drafts it from the case file. Facts must carry #[…] citations that resolve in the case, law may only come from the
// rules and statutes in the law library (motion-builder.js), and the citation check runs on the draft before it
// opens in the editor.

/** Drafts a motion into the drafts list: { draft, title, facts, dropped, unoffered, check } */
window.draftMotion = async function draftMotion(kind, { focus = "", outside = false } = {}) {
  const m = MotionBuilder.MOTIONS[kind];
  if (!m) throw new Error(`Unknown motion "${kind}". Choose: ${Object.keys(MotionBuilder.MOTIONS).join(", ")}.`);
  const ctx = getDocumentContext();
  const jurisdiction = { id: (ctx.jurisdiction && ctx.jurisdiction.id) || "US", name: (ctx.jurisdiction && ctx.jurisdiction.name) || "Court" };
  const offered = MotionBuilder.authorities(caseData, kind, jurisdiction.id);
  const messages = MotionBuilder.buildMessages(caseData, kind, {
    jurisdiction, role: ctx.activeRole.toLowerCase(), focus,
    exhibits: CaseDocs.exhibits(caseData), caseTitle: (caseData.caseInfo && caseData.caseInfo.caseNumber) || ""
  });
  const run = () => streamFetchJSON({
    model: MODEL_NAME, temperature: 0.2, messages,
    response_format: { type: "json_schema", json_schema: { name: "motion_draft", strict: true, schema: MotionBuilder.SCHEMA } }
  }, `Drafting ${m.title.toLowerCase()}`);
  const reply = window.agentPool ? await agentPool.run(() => run(), { label: `Motion builder · ${m.title}`, group: "motion-builder", outside }) : await run();
  if (!reply) throw new Error("No draft came back.");
  const motion = MotionBuilder.normalize(reply, caseData, offered);
  motion.history = ProceduralHistory.html(caseData, proceduralHistoryOpts({ esc }));
  const title = m.title.toUpperCase();
  const html = `
    ${docCourtHeader(ctx)}
    ${docCaption(ctx)}
    ${docTitleBlock(title)}
    ${MotionBuilder.bodyHtml(motion, { esc })}
    ${docSignatureBlock(ctx)}
    ${docCertificateOfService(ctx, title)}`;
  createDraft("motion", m.title, html);
  const draft = caseData.drafts[0];
  let check = null;
  try {
    check = await runCitationCheck(CaseSearch.htmlToText(html));
    draft.citationCheck = check;
  } catch (e) { check = { error: e.message }; }
  saveCaseState();
  return { draft, title: draft.title, facts: motion.facts.length, sections: motion.argument.length, dropped: motion.dropped, droppedFacts: motion.droppedFacts, unoffered: motion.unoffered, check };
};

window.openMotionBuilder = function openMotionBuilder(startKind) {
  const content = document.createElement("div");
  content.className = "motion-builder";
  const kinds = Object.entries(MotionBuilder.MOTIONS);
  content.innerHTML = `
    <p class="mb-intro">Pick a motion and the AI drafts it from your case: every fact cites a page in the case, and law comes only from your law library. Read it and fix it before you file.</p>
    <label>Motion <select data-mb-kind>${kinds.map(([k, m]) => `<option value="${k}">${esc(m.title)}</option>`).join("")}</select></label>
    <p class="mb-short" data-mb-short></p>
    <label>What should it cover? (optional) <textarea data-mb-focus rows="3" placeholder="For example: their answers to Interrogatories 3 and 7 are evasive"></textarea></label>
    <div class="mb-auth" data-mb-auth></div>
    <div class="mb-actions"><button type="button" class="btn btn-primary" data-mb-build>Draft the motion</button></div>
    <div class="mb-status" data-mb-status></div>`;
  const sel = content.querySelector("[data-mb-kind]");
  const show = () => {
    const kind = sel.value;
    const ctx = getDocumentContext();
    content.querySelector("[data-mb-short]").textContent = MotionBuilder.MOTIONS[kind].short;
    const auth = MotionBuilder.authorities(caseData, kind, (ctx.jurisdiction && ctx.jurisdiction.id) || "US");
    content.querySelector("[data-mb-auth]").innerHTML = auth.length
      ? `<strong>Law it may cite:</strong> ${auth.map(a => esc(a.citation)).join("; ")}`
      : `<strong>No matching rules in your law library.</strong> The draft will argue from the facts; add the rule before filing.`;
  };
  if (startKind && MotionBuilder.MOTIONS[startKind]) sel.value = startKind;
  sel.addEventListener("change", show);
  show();
  const status = content.querySelector("[data-mb-status]");
  content.querySelector("[data-mb-build]").addEventListener("click", async e => {
    e.target.disabled = true;
    status.textContent = "Drafting…";
    try {
      const out = await draftMotion(sel.value, { focus: content.querySelector("[data-mb-focus]").value });
      const notes = [
        `${out.facts} cited fact${out.facts === 1 ? "" : "s"}, ${out.sections} argument section${out.sections === 1 ? "" : "s"}.`,
        out.dropped ? `${out.dropped} citation${out.dropped === 1 ? "" : "s"} that pointed at nothing in the case ${out.dropped === 1 ? "was" : "were"} left out.` : "",
        out.droppedFacts ? `${out.droppedFacts} fact${out.droppedFacts === 1 ? "" : "s"} left with no citation ${out.droppedFacts === 1 ? "was" : "were"} left out.` : "",
        out.unoffered.length ? `Check these: the AI cited law that isn't in your library: ${out.unoffered.join("; ")}.` : "",
        out.check && out.check.findings && out.check.findings.length ? `The citation check found ${out.check.findings.length} thing${out.check.findings.length === 1 ? "" : "s"} to look at.` : ""
      ].filter(Boolean);
      status.innerHTML = `<p><strong>${esc(out.title)}</strong> is in your drafts.</p>${notes.map(n => `<p class="mb-note">${esc(n)}</p>`).join("")}
        <p class="mb-note">Most courts want a proposed order filed with a motion. <button type="button" class="btn btn-sm" data-mb-order="${esc(out.draft.id)}">Draft the proposed order</button></p>`;
    } catch (err) {
      status.textContent = `Couldn't draft: ${err.message}`;
    } finally { e.target.disabled = false; }
  });
  content.addEventListener("click", ev => {
    const btn = ev.target.closest("[data-mb-order]");
    if (!btn) return;
    const r = draftProposedOrder(btn.dataset.mbOrder);
    if (r.error) notify(r.error, "error");
    else btn.replaceWith(Object.assign(document.createElement("strong"), { textContent: `${r.draft.title} is in your drafts.` }));
  });
  return openDialog({ title: "Motion builder", content, actions: [{ label: "Close", value: null }] });
};
