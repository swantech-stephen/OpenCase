// Function Module: removeItem
window.removeItem = function removeItem(category, index) {
  if (Array.isArray(caseData[category])) {
    caseData[category].splice(index, 1);
    
    // Re-index remaining exhibit IDs sequentially if an exhibit was deleted
    if (category === 'exhibits') {
      reindexExhibits();
    }
    
    refreshView(category);
  }
}
