// Function Module: discoveryDocOptionsHtml / setDiscoveryDocOption
// Per-case settings for the Definitions and Instructions sections of discovery documents
// (interrogatories, requests for production and requests for admission). Shown in Case information.
window.discoveryDocOptionsHtml = function discoveryDocOptionsHtml(info) {
  const days = DocInstructions.responseDays({ info });
  return `
    <p class="subsection-title">Discovery documents</p>
    <p class="panel-hint">Interrogatories, requests for production and requests for admission can start with standard definitions and instructions. You can still edit them in the document.</p>
    <div class="radio-row">
      <label><input type="checkbox" ${DocDefinitions.isEnabled({ info }) ? "checked" : ""} onchange="setDiscoveryDocOption('includeDefinitions', this.checked)"> Include definitions</label>
      <label><input type="checkbox" ${DocInstructions.isEnabled({ info }) ? "checked" : ""} onchange="setDiscoveryDocOption('includeInstructions', this.checked)"> Include instructions</label>
    </div>
    <div class="field-grid">
      <div class="field">
        <label class="field-label" for="info-responseDays">Days to respond after service</label>
        <input id="info-responseDays" type="number" min="1" max="365" step="1" class="field-input" value="${days}" onchange="setDiscoveryDocOption('responseDays', this.value)" />
      </div>
    </div>`;
}

window.setDiscoveryDocOption = function setDiscoveryDocOption(field, value) {
  if (!caseData.caseInfo) caseData.caseInfo = {};
  if (field === "responseDays") {
    // Anything that is not a whole number of days from 1 to 365 goes back to the default
    const days = DocInstructions.responseDays({ info: { responseDays: value } });
    caseData.caseInfo.responseDays = days;
    const input = document.getElementById("info-responseDays");
    if (input) input.value = days;
  } else {
    caseData.caseInfo[field] = Boolean(value);
  }
  saveCaseState();
}
