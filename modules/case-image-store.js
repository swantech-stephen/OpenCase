// Shared module: CaseImageStore
// How the case is kept in this browser's IndexedDB (issue #70). Page images are most of a large case, and saving
// them with the case meant copying tens of MB on every edit, which froze the page. Instead each image is saved
// once under its own key and the case record holds a short reference in its place:
//
//   imageBase64: "data:image/jpeg;base64,..."   ->   imageBase64: "opencase-image:1a2b3c4d5e6f70-301331"
//
// split() makes that small record, join() puts the images back. Pure logic with no storage or DOM code; the
// browser does the reading and writing (save-case-state.js, load-case-state.js).
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.CaseImageStore = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const REF_PREFIX = "opencase-image:";
  const FIELD = "imageBase64";
  // Smaller images (and anything that isn't a data URL) stay in the record
  const MIN_LENGTH = 2048;
  // Record format marker: a record without it is from before images were stored apart
  const FORMAT = 2;

  const isRef = value => typeof value === "string" && value.startsWith(REF_PREFIX);
  const storable = value => typeof value === "string" && value.length >= MIN_LENGTH && value.startsWith("data:");

  /**
   * The case as a record to store, and the images it refers to. `idOf(dataUrl)` names an image by its content, so
   * the same image always gets the same reference and is only written once.
   * Returns { record, images: Map(ref -> dataUrl) }. The case itself is not changed.
   */
  function split(caseData, idOf) {
    const images = new Map();
    const text = JSON.stringify(caseData, (key, value) => {
      if (key !== FIELD || !storable(value)) return value;
      const ref = REF_PREFIX + idOf(value);
      images.set(ref, value);
      return ref;
    });
    return { record: text === undefined ? null : JSON.parse(text), images };
  }

  // Calls visit(holder) for every object that has an image field, however deep
  function eachImageHolder(node, visit) {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      node.forEach(child => eachImageHolder(child, visit));
      return;
    }
    if (Object.prototype.hasOwnProperty.call(node, FIELD)) visit(node);
    for (const key of Object.keys(node)) {
      const child = node[key];
      if (child && typeof child === "object") eachImageHolder(child, visit);
    }
  }

  /** Every image reference in a stored record, each once. */
  function refsIn(record) {
    const refs = new Set();
    eachImageHolder(record, holder => { if (isRef(holder[FIELD])) refs.add(holder[FIELD]); });
    return [...refs];
  }

  /**
   * Puts the images back into a stored record, in place. `lookup(ref)` gives the data URL or nothing. A page whose
   * image is missing keeps its text and loses only the image. Returns the number of missing images.
   */
  function join(record, lookup) {
    let missing = 0;
    eachImageHolder(record, holder => {
      const value = holder[FIELD];
      if (!isRef(value)) return;
      const image = lookup(value);
      if (typeof image === "string" && image) holder[FIELD] = image;
      else {
        delete holder[FIELD];
        missing += 1;
      }
    });
    return missing;
  }

  return { REF_PREFIX, FIELD, MIN_LENGTH, FORMAT, isRef, split, refsIn, join };
});
