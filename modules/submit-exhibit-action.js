// Function Module: submitExhibitAction
window.submitExhibitAction = async function submitExhibitAction(index) {
  const inputEl = document.getElementById(`action-input-${index}`);
  const val = inputEl ? inputEl.value.trim() : "";

  if (!val) {
    notify("Describe the exhibit before saving.", "error");
    inputEl?.focus();
    return;
  }

  if (CaseDocs.exhibits(caseData)[index]) {
    CaseDocs.exhibits(caseData)[index].userDescription = val;
     
    renderAll();
    logAI("User Notes Updated", `Updated notes for ${CaseDocs.exhibits(caseData)[index].id}.`);
    if (typeof reimportExhibit === "function") {
      await reimportExhibit(index);
    }
  }
}
