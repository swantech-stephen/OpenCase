// Function Module: syncRoleUI
window.syncRoleUI = function syncRoleUI() {
  const currentRole = caseData.partyRole || "PLAINTIFF";
  const selectEl = document.getElementById("partyRoleSelect");
  if (selectEl && selectEl.value !== currentRole) {
    selectEl.value = currentRole;
  }
}
