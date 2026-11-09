// Function Module: loadCaseState
window.loadCaseState = async function loadCaseState() {
  // The demo never reads or writes a saved case, even for a signed-in visitor
  if (IS_DEMO) return startDemoWorkspace();
  let restoredFromCloud = false;
  checkAiAvailability();
  try {
    const me = await fetch('/api/auth/me').then(res => (res.ok ? res.json() : null));
    if (me?.user?.id) caseStorageKey = `opencase:case:${me.user.id}`;

    if (window.idbKeyval) {
      await idbKeyval.del(LEGACY_CASE_STORAGE_KEY);
      const stored = caseStorageKey ? await idbKeyval.get(caseStorageKey) : null;
      if (stored && Array.isArray(stored.caseData?.exhibits)) {
        caseData = stored.caseData;
        cloudSyncHash = stored.cloudSyncHash ?? null;
        cloudSyncedAt = stored.cloudSyncedAt ?? null;
        migrateExhibitsToGroupedFormat();
      } else if (caseStorageKey) {
        // No copy in this browser (new device, or after logout): pick up the cloud copy
        restoredFromCloud = await restoreCaseFromCloud();
      }
    }
  } catch (err) {
    console.error("Failed to load saved case:", err);
  }

  normalizeCaseData();
  caseStateLoaded = true;
  renderAll();
  if (restoredFromCloud) markCloudSynced();
}
