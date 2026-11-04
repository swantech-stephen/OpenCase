// Function Module: getActionItems
window.getActionItems = function getActionItems() {
  const actions = [];
  
  caseData.exhibits.forEach((ex, idx) => {
    if (!ex.userDescription || ex.userDescription.trim() === "") {
      actions.push({
        type: "EXHIBIT_DESCRIPTION_MISSING",
        exhibitIndex: idx,
        exhibitId: ex.id,
        // Grouped exhibits keep the file name on each page, not on the exhibit
        sourceFile: ex.sourceFile || ex.pages?.[0]?.sourceFile || "",
        title: `Add user description to ${ex.id}`
      });
    }
  });

  return actions;
}
