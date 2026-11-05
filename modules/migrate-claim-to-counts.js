// Function Module: migrateClaimToCounts
window.migrateClaimToCounts = function migrateClaimToCounts() {
  if (!Array.isArray(caseData.counts)) {
    const legacy = [];
    if (Array.isArray(caseData.claims) && caseData.claims.length > 0) {
      caseData.claims.forEach(claim => {
        if (claim && typeof claim === "object") {
          legacy.push({ title: claim.title || claim.name || claim.claim || "", description: claim.description || claim.body || claim.text || "" });
        } else if (claim) {
          legacy.push({ title: "", description: String(claim) });
        }
      });
    } else if (String(caseData.claimSummary ?? "").trim()) {
      legacy.push({ title: "", description: String(caseData.claimSummary).trim() });
    }
    caseData.counts = legacy;
  }
  delete caseData.claimSummary;
  delete caseData.claims;

  caseData.counts = caseData.counts
    .filter(count => count && typeof count === "object")
    .map(count => ({
      id: count.id || newCountId(),
      title: String(count.title ?? "").trim(),
      description: String(count.description ?? ""),
      answer: String(count.answer ?? ""),
      servedBy: count.servedBy
    }));
}
