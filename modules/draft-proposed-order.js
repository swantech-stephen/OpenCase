// Proposed order for a motion draft (#479): the Proposed order button on a motion in Drafts, the motion builder's
// offer after drafting, and the draft_proposed_order agent tool all call this. The logic is in proposed-order.js.
window.draftProposedOrder = function draftProposedOrder(draftId) {
  const motion = (caseData.drafts || []).find(d => d.id === draftId);
  if (!motion) return { error: "No such draft." };
  if (!ProposedOrder.isMotion(motion)) return { error: `“${motion.title}” isn't a motion.` };
  const have = ProposedOrder.orderFor(caseData, motion);
  if (have) { openDraft(have.id); return { draft: have, existed: true }; }
  const ctx = getDocumentContext();
  const chrome = courtDocumentChrome();
  const relief = ProposedOrder.reliefOf(motion.html);
  const movant = ProposedOrder.movantOf(motion.html, [ctx.activeRole, ctx.activeParty].filter(Boolean).join(" "));
  const title = "[PROPOSED] ORDER";
  const html = `<div data-template="proposed-order" style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.6; padding: 20px;">
    ${chrome.courtHeader(ctx)}${chrome.caption(ctx, title)}${chrome.titleBlock(title)}
    ${ProposedOrder.bodyHtml({ motionTitle: motion.title, movant, relief })}
    <p>${[].concat(chrome.signerLines(ctx) || []).join("<br>")}</p>
  </div>`;
  createDraft("proposed-order", ProposedOrder.titleFor(motion.title), html);
  const draft = caseData.drafts[0];
  draft.forDraft = motion.id;
  saveCaseState(); renderDrafts();
  return { draft, relief: !!relief };
};
