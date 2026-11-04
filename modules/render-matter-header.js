// Function Module: renderMatterHeader
window.renderMatterHeader = function renderMatterHeader() {
  const info = caseData.caseInfo || {};
  const titleEl = document.getElementById("matterTitle");
  if (titleEl) {
    const caption = info.plaintiff || info.defendant
      ? `${info.plaintiff || "Plaintiff"} v. ${info.defendant || "Defendant"}`
      : "New case";
    titleEl.innerHTML = `${esc(caption)}${caseData.isSample ? '<span class="sample-badge">Sample</span>' : ""}`;
    document.title = caption === "New case" ? "OpenCase" : `${caption} – OpenCase`;
  }

  document.getElementById("gettingStarted")?.classList.toggle("hidden", caseHasContent());

  const pleadingItem = document.getElementById("newPleadingMenuItem");
  if (pleadingItem) {
    pleadingItem.textContent = caseData.partyRole === "DEFENDANT" ? "Answer and counterclaim" : "Complaint";
  }
}
