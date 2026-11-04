// Function Module: latestPleadingDraft
window.latestPleadingDraft = function latestPleadingDraft() {
  const ourType = caseData.partyRole === "DEFENDANT" ? "answer" : "complaint";
  const drafts = (caseData.drafts || []).slice().sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  return drafts.find(d => d.type === ourType) || drafts.find(d => d.type === "pleading") || null;
}
