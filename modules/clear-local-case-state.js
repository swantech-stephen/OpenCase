// Function Module: clearLocalCaseState
window.clearLocalCaseState = async function clearLocalCaseState() {
  clearTimeout(saveCaseTimer);
  caseStateLoaded = false; // stop any further autosave before the page goes away
  try {
    if (window.idbKeyval && caseStorageKey) {
      await idbKeyval.del(caseStorageKey);
      await deleteCaseImagesFromBrowser();
      await idbKeyval.del(caseHistoryKey());
      caseHistory = null;
    }
  } catch (err) {
    console.error("Failed to clear saved case:", err);
  }
}
