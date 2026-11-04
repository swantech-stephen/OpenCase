// Function Module: renderAll
window.renderAll = function renderAll() {
  syncRoleUI();
  renderMatterHeader();
  renderExhibits();
  renderAnswer();
  renderDiscoveryDocs();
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
