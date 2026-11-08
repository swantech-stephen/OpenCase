// Function Module: renderAll
window.renderAll = function renderAll() {
  syncRoleUI();
  renderMatterHeader();
  renderExhibits();
  renderAnswer();
  renderDiscoveryDocs();
  renderClerkDocs();
  renderClerkCalendar();
  renderActionItems();
  renderCaseInfo();
  renderTimeline();
  renderCounts();
  renderRelief();
  renderDiscovery();
  renderDrafts();
  if (window.renderCaseChat) renderCaseChat();
  applyAiAvailability();
  saveCaseState();
}
