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
  // The installed app's offline copy (#350): forget which case to open, and the app files, so a shared computer
  // shows nothing after signing out
  try { localStorage.removeItem("opencase-last-case-key"); } catch {}
  try { if (window.caches) for (const key of await caches.keys()) if (key.startsWith("opencase-app")) await caches.delete(key); } catch {}
}
