// Function Module: renderMatterHeader
window.renderMatterHeader = function renderMatterHeader() {
  const info = caseData.caseInfo || {};
  const titleEl = document.getElementById("matterTitle");
  if (titleEl) {
    const caption = info.plaintiff || info.defendant
      ? `${info.plaintiff || "Plaintiff"} v. ${info.defendant || "Defendant"}`
      : MatterType.emptyTitle(caseData);
    titleEl.innerHTML = `${esc(caption)}${caseData.isSample ? '<span class="sample-badge">Sample</span>' : ""}`;
    document.title = !(info.plaintiff || info.defendant || MatterType.nameOf(caseData)) ? "SuperSuit" : `${caption} – SuperSuit`;
  }

  document.getElementById("gettingStarted")?.classList.toggle("hidden", caseHasContent());
  renderGettingStartedKinds();

  const pleadingItem = document.getElementById("newPleadingMenuItem");
  if (pleadingItem) {
    pleadingItem.textContent = caseData.partyRole === "DEFENDANT" ? "Answer and counterclaim" : "Complaint";
  }
}
