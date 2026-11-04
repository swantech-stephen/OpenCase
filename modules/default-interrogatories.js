// Function Module: defaultInterrogatories
window.defaultInterrogatories = function defaultInterrogatories(ctx) {
  const { isDefense } = ctx;
  const interrogatories = [
    `Identify each person who assisted in answering these interrogatories, including their full name, address, telephone number, and relationship to ${ctx.opposingRole}.`,
    `Identify all persons known to ${ctx.opposingRole} who have personal knowledge of any facts, circumstances, or events alleged in the pleadings, specifying the substance of their knowledge.`,
    `Set forth in detail ${isDefense ? "Plaintiff's factual and legal basis for each cause of action or claim for damages asserted in the Complaint" : "Defendant's factual and legal basis for each defense or affirmative defense raised in Defendant's Answer"}.`,
    `Identify all written communications, electronic records, text messages, emails, or notes between Plaintiff and Defendant regarding the subject matter of this action.`
  ];

  // Claim-specific interrogatories
  const claimTitles = (caseData.counts || []).map(count => count.title).filter(Boolean);

  if (claimTitles.length > 0) {
    claimTitles.forEach(claimTitle => {
      interrogatories.push(isDefense
        ? `State all facts, evidence, calculations, and witness testimony upon which Plaintiff relies to support the claim for: ${claimTitle}.`
        : `State all facts, evidence, and witness testimony upon which Defendant relies to refute or contest Plaintiff's claim for: ${claimTitle}.`);
    });
  } else {
    interrogatories.push(isDefense
      ? `State all facts, itemizations, calculations, and witness testimony upon which Plaintiff relies to calculate all alleged monetary damages.`
      : `State all facts, evidence, and witness testimony upon which Defendant relies to contest or deny liability for the damages Plaintiff claims in this action.`);
  }

  interrogatories.push(isDefense
    ? `Identify every document, receipt, estimate, or financial record that Plaintiff intends to introduce to substantiate the alleged monetary loss.`
    : `Itemize and detail all damages, offsets, or calculations Defendant contends should apply to reduce or bar Plaintiff's recovery in this matter.`);

  return interrogatories;
}
