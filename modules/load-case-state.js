// Function Module: loadCaseState
window.loadCaseState = async function loadCaseState() {
  // The demo never reads or writes a saved case, even for a signed-in visitor
  if (IS_DEMO) return startDemoWorkspace();
  let restoredFromCloud = false;
  let wasInSync = false;
  checkAiAvailability();
  try {
    // Offline (#350): the server can't be reached, so open the case this browser had last
    const me = await fetch('/api/auth/me').then(res => (res.ok ? res.json() : null), () => {
      try { const last = localStorage.getItem("opencase-last-case-key"); if (last) caseStorageKey = last; } catch {}
      return null;
    });
    // A case someone shared (#131) has its own copy in this browser, so opening it never touches your own
    if (me?.user?.id) caseStorageKey = `opencase:case:${me.user.id}${me.caseOwner ? `:shared:${me.caseOwner}` : ""}`;
    if (me?.user?.id) { try { localStorage.setItem("opencase-last-case-key", caseStorageKey); } catch {} }
    caseOwnerId = me?.caseOwner || null;
    if (me?.user?.id) setTimeout(() => loadCaseAccess(), 0);
    // The administrator requires two-factor sign-in and this account hasn't set it up (issue #178)
    if (me?.needsTwoFactor) setTimeout(() => openAccountSecurity({ required: true }), 0);

    if (window.idbKeyval) {
      await idbKeyval.del(LEGACY_CASE_STORAGE_KEY);
      const stored = caseStorageKey ? await readCaseFromBrowser() : null;
      if (stored && CaseDocs.looksLikeCase(stored.caseData)) {
        caseData = stored.caseData;
        cloudSyncHash = stored.cloudSyncHash ?? null;
        cloudSyncedAt = stored.cloudSyncedAt ?? null;
        cloudVersion = stored.cloudVersion ?? null;
        // A case saved before tagged documents is moved to the new shape below; when it matched the cloud copy
        // it still does (same content, newer layout), so it isn't shown as unsaved because of the move alone
        // (A fingerprint saved before issue #70 is in the older format)
        wasInSync = cloudSyncHash !== null && (fingerprintCase(caseData) === cloudSyncHash || fingerprintCaseLegacy(caseData) === cloudSyncHash);
      } else if (caseStorageKey && !me?.needsTwoFactor) {
        // No copy in this browser (new device, or after logout): pick up the cloud copy
        restoredFromCloud = await restoreCaseFromCloud();
      }
    }
  } catch (err) {
    console.error("Failed to load saved case:", err);
  }

  normalizeCaseData();
  caseStateLoaded = true;
  // The first render fills in what older cases lack (Bates numbers, an empty chat), so the fingerprint is
  // taken after it, all in the same pass
  renderAllNow();
  if (wasInSync) cloudSyncHash = fingerprintCase(caseData);
  if (restoredFromCloud) markCloudSynced();
  resumeSearchJump();   // a result picked in Search all matters, in the matter it belongs to
  // Docket watch (#218): check the case's docket once a day, after the case has loaded
  if (window.DocketWatch && window.autoCheckDocket) autoCheckDocket();
  // Watched web pages (#363): checked on their schedule while the case is open
  if (window.PageWatch && window.startPageWatch && !IS_DEMO) startPageWatch();
  // A pop-out window (the mock trial or the case board on its own) shows its panel once the case is in
  if (window.startCaseWindow) startCaseWindow();
  // The installed app (#350): offline support, reminders and quick actions
  if (window.startAppFeatures && !IS_DEMO) startAppFeatures();
}
