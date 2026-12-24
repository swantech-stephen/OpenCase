// Function Module: renderAll
// renderAllNow does the full, synchronous re-render of every panel. renderAll is the entry point everything
// calls: it coalesces repeated calls within one burst into a single trailing render (see render-scheduler.js,
// issue #70). Use renderAllNow() where a caller truly needs a second fresh render in the same burst.
window.renderAllNow = function renderAllNow() {
  syncRoleUI();
  applyMatterType();
  applyPacks();
  renderMatterHeader();
  window.applySmallClaimsMode?.();
  renderDocumentList(); // exhibits, the answer and discovery documents (issue #82)
  renderClerkDocs();
  renderClerkCalendar();
  renderNextSteps();
  renderActionItems();
  renderDeadlines();
  window.renderRecordsHome?.();
  renderCaseInfo();
  renderTimeline();
  renderCounts();
  renderRelief();
  renderDiscovery();
  renderDrafts();
  renderWorkspaceTabs();
  if (window.renderCaseChat) renderCaseChat();
  if (window.renderUserQuestionsBadge) renderUserQuestionsBadge();
  if (window.renderWaitingBadge) renderWaitingBadge();
  applyAiAvailability();
  updateCaseHash();
  saveCaseState();
}

window.renderAll = function renderAll() {
  if (!window.renderAllScheduler) {
    window.renderAllScheduler = RenderScheduler.createCoalescer(() => window.renderAllNow());
  }
  window.renderAllScheduler.request();
}
