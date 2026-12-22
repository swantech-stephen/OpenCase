// Function Module: the cloud copy's page images, kept apart from the case (#1340).
// Saving sends only the images the server doesn't hold yet, then the case with a short reference in place of each.
// Loading gets the case, takes the images this browser already holds from its own storage, and asks the server for
// the rest. The references are the ones this browser's own storage uses (case-image-store.js), named for each
// image's contents, so the same image is the same reference everywhere.

// About this much image text per request
const CLOUD_IMAGE_BATCH = 6 * 1024 * 1024;

const cloudImagesFail = async (res, what) => {
  const body = await res.json().catch(() => ({}));
  const err = new Error(body.error || `${what} (HTTP ${res.status})`);
  err.status = res.status;
  return err;
};
const cloudImagesPost = (url, body) => fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

/** The case as the cloud keeps it: { record, images: Map(ref -> image) }, with open edits and the case hash in it */
window.cloudCaseRecord = function cloudCaseRecord() {
  flushActiveDraft();
  updateCaseHash();
  return CaseImageStore.split(caseData, CaseHash.contentId);
};

/**
 * Sends the images the server lacks (or just `only`, a list of references it said were missing). `onProgress(sent,
 * total)` is called as they go. Returns how many were sent.
 */
window.sendCloudImages = async function sendCloudImages(images, { only = null, onProgress = null } = {}) {
  if (!images || !images.size) return 0;
  let need = only;
  if (!need) {
    const res = await cloudImagesPost("/api/case/images/missing", { refs: [...images.keys()] });
    if (!res.ok) throw await cloudImagesFail(res, "Couldn't check the page images");
    need = (await res.json()).missing || [];
  }
  need = need.filter(ref => images.has(ref));
  let sent = 0;
  for (let i = 0; i < need.length;) {
    const batch = {};
    let size = 0;
    do { batch[need[i]] = images.get(need[i]); size += batch[need[i]].length; i++; } while (i < need.length && size + images.get(need[i]).length <= CLOUD_IMAGE_BATCH);
    const res = await cloudImagesPost("/api/case/images", { images: batch });
    if (!res.ok) throw await cloudImagesFail(res, "Couldn't send the page images");
    const out = await res.json().catch(() => ({}));
    if (out.refused && out.refused.length) throw new Error(`The server refused ${out.refused.length} page image${out.refused.length === 1 ? "" : "s"}.`);
    sent += Object.keys(batch).length;
    if (onProgress) onProgress(sent, need.length);
  }
  return sent;
};

/**
 * Puts the page images back into a case loaded from the cloud, in place. Images this browser holds come from its own
 * storage; the rest from the server (`token`: a read-only share link's). A page whose image can't be found keeps
 * its text. Returns how many images were missing.
 */
window.joinCloudImages = async function joinCloudImages(record, { token = "" } = {}) {
  const refs = CaseImageStore.refsIn(record);
  if (!refs.length) return 0;
  const found = new Map();
  try {
    const local = await idbKeyval.getMany(refs.map(ref => `${caseStorageKey}:${ref}`));
    refs.forEach((ref, i) => { if (typeof local[i] === "string" && local[i]) found.set(ref, local[i]); });
  } catch { /* this browser's storage can't be read: everything comes from the server */ }
  let want = refs.filter(ref => !found.has(ref));
  const url = token ? `/api/shared/${encodeURIComponent(token)}/images` : "/api/case/images/get";
  while (want.length) {
    const res = await cloudImagesPost(url, { refs: want.slice(0, 400) });
    if (!res.ok) throw await cloudImagesFail(res, "Couldn't load the page images");
    const out = await res.json();
    const got = Object.entries(out.images || {});
    got.forEach(([ref, data]) => found.set(ref, data));
    // What this answer had no room for comes first next time; a reference the server has no image for is dropped
    const later = new Set(out.more || []);
    const next = [...want.slice(0, 400).filter(ref => later.has(ref)), ...want.slice(400)];
    if (!got.length && next.length === want.length) break;   // nothing moved: don't ask forever
    want = next;
  }
  const missing = CaseImageStore.join(record, ref => found.get(ref));
  if (missing) {
    console.warn(`${missing} page image(s) of the cloud copy were missing.`);
    if (typeof logAI === "function") logAI("Warning", `${missing} page ${missing === 1 ? "image was" : "images were"} missing from the cloud copy. The pages kept their text.`);
  }
  return missing;
};

/**
 * A cloud copy as text, with its page images back in place. A copy saved with its images inside comes back as the
 * same text; one saved with references comes back as the case object.
 */
window.cloudCaseWithImages = async function cloudCaseWithImages(text, opts) {
  if (typeof text !== "string" || !text.includes(CaseImageStore.REF_PREFIX)) return text;
  let record = JSON.parse(text);
  if (typeof record === "string") record = JSON.parse(record);
  await joinCloudImages(record, opts);
  return record;
};
