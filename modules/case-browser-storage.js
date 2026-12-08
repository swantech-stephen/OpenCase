// Function Module: writeCaseToBrowser, readCaseFromBrowser, deleteCaseImagesFromBrowser
// Saving and loading the case in this browser's IndexedDB, with page images stored apart from the case record
// (see case-image-store.js, issue #70). Images are written once each and found again by reference; images the
// case no longer uses are deleted after a save.

const caseImageKey = ref => `${caseStorageKey}:${ref}`;
let caseWriteChain = Promise.resolve();

/** Saves the case. Saves run one after another, so a slow one can't land after a newer one. */
window.writeCaseToBrowser = function writeCaseToBrowser() {
  const run = async () => {
    const { record, images } = CaseImageStore.split(caseData, CaseHash.contentId);
    // Only images this browser doesn't hold yet are written; each is copied on its own, once
    const fresh = [...images].filter(([ref]) => !storedCaseImageRefs.has(ref));
    if (fresh.length) {
      await idbKeyval.setMany(fresh.map(([ref, dataUrl]) => [caseImageKey(ref), dataUrl]));
      fresh.forEach(([ref]) => storedCaseImageRefs.add(ref));
    }
    await idbKeyval.set(caseStorageKey, { caseData: record, cloudSyncHash, cloudSyncedAt, format: CaseImageStore.FORMAT });
    // Only after the record no longer refers to them
    const unused = [...storedCaseImageRefs].filter(ref => !images.has(ref));
    if (unused.length) {
      await idbKeyval.delMany(unused.map(caseImageKey));
      unused.forEach(ref => storedCaseImageRefs.delete(ref));
    }
  };
  caseWriteChain = caseWriteChain.catch(() => {}).then(run);
  return caseWriteChain;
};

/**
 * The case as last saved, with its images back in place, or null. A record saved before images were stored apart
 * holds them itself and is returned as it is; the next save moves them out.
 */
window.readCaseFromBrowser = async function readCaseFromBrowser() {
  const stored = await idbKeyval.get(caseStorageKey);
  if (!stored || !stored.caseData) return stored || null;
  // Every image this browser holds for the case, used or not, so the next save deletes any left unused
  const prefix = `${caseStorageKey}:`;
  storedCaseImageRefs = new Set((await idbKeyval.keys())
    .filter(key => typeof key === "string" && key.startsWith(prefix + CaseImageStore.REF_PREFIX))
    .map(key => key.slice(prefix.length)));
  if (stored.format === CaseImageStore.FORMAT) {
    const refs = CaseImageStore.refsIn(stored.caseData);
    const found = refs.length ? await idbKeyval.getMany(refs.map(caseImageKey)) : [];
    const byRef = new Map(refs.map((ref, i) => [ref, found[i]]));
    refs.forEach(ref => { if (typeof byRef.get(ref) !== "string") storedCaseImageRefs.delete(ref); });
    const missing = CaseImageStore.join(stored.caseData, ref => byRef.get(ref));
    if (missing) {
      console.warn(`${missing} page image(s) of the saved case were missing in this browser.`);
      logAI("Warning", `${missing} page ${missing === 1 ? "image was" : "images were"} missing from this browser's copy of the case. The pages kept their text.`);
    }
  }
  return stored;
};

/** Removes every stored page image of this user's case, for when the browser copy is cleared. */
window.deleteCaseImagesFromBrowser = async function deleteCaseImagesFromBrowser() {
  const prefix = `${caseStorageKey}:${CaseImageStore.REF_PREFIX}`;
  const keys = (await idbKeyval.keys()).filter(key => typeof key === "string" && key.startsWith(prefix));
  if (keys.length) await idbKeyval.delMany(keys);
  storedCaseImageRefs = new Set();
};
