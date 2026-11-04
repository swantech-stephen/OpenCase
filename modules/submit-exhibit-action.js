// Function Module: submitExhibitAction
window.submitExhibitAction = async function submitExhibitAction(index) {
  const inputEl = document.getElementById(`action-input-${index}`);
  const val = inputEl ? inputEl.value.trim() : "";

  if (!val) {
    notify("Describe the exhibit before saving.", "error");
    inputEl?.focus();
    return;
  }

  if (caseData.exhibits[index]) {
    caseData.exhibits[index].userDescription = val;
     
    renderAll();
    logAI("User Notes Updated", `Updated notes for ${caseData.exhibits[index].id}.`);
    if (typeof reimportExhibit === "function") {
      await reimportExhibit(index);
    }
  }
}
