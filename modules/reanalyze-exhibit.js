// Function Module: reanalyzeExhibit
window.reanalyzeExhibit = async function reanalyzeExhibit(exhibitIndex) {
  const exhibit = CaseDocs.exhibits(caseData)[exhibitIndex];
  if (!exhibit) return;

  // 1. Reset AI fields so the UI reflects that analysis is in progress
  exhibit.relevance = "Re-analyzing exhibit with AI...";
  exhibit.isAnalyzing = true; 
  
   
  renderAll();

  // 2. Force AI re-analysis
  if (typeof analyzeAndStoreExhibit === "function") {
    try {
      await analyzeAndStoreExhibit(exhibit, exhibitIndex);
    } catch (err) {
      console.error("Failed to reanalyze exhibit:", err);
      exhibit.relevance = "Failed to re-analyze. Click reanalyze to try again.";
    } finally {
      exhibit.isAnalyzing = false;
       
      renderAll();
    }
  }
}
