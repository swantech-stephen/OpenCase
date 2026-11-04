// Function Module: renderAll
window.renderAll = function renderAll() {
  syncRoleUI();
  renderMatterHeader();
  renderExhibits();
  renderAnswer();
  renderDiscoveryDocs();
  renderClerkDocs();
  renderActionItems();
  renderCaseInfo();
  renderTimeline();
  renderCounts();
  renderRelief();
  renderDiscovery();
  renderDrafts();
  applyAiAvailability();
  saveCaseState();
}
