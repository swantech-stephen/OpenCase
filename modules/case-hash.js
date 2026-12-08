// Shared module: CaseHash
// A short content hash of a case (issue #79). It is stored on the case as caseData.caseHash, changes with every
// edit and travels with the JSON export, so two copies of a case can be told apart (or matched) at a glance.
// The stored hash itself is left out of what gets hashed, so recomputing it never changes it.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.CaseHash = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const FIELD = "caseHash";

  // cyrb53: a fast, well-mixed 53-bit string hash, rendered as 14 hex digits
  function hashString(str, seed = 0) {
    let h1 = 0xdeadbeef ^ seed;
    let h2 = 0x41c6ce57 ^ seed;
    for (let i = 0; i < str.length; i++) {
      const ch = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    const n = 4294967296 * (2097151 & h2) + (h1 >>> 0);
    return n.toString(16).padStart(14, "0");
  }

  // Page images and long extracted text make up nearly all of a large case (tens of MB). Hashing all of it on
  // every render made the app lag (issue #70), so a long string is stood in for by its own digest, worked out
  // once per string and remembered. Any change to it still changes the case's hash.
  const LONG_STRING = 2048;
  const MAX_REMEMBERED = 5000;
  const ids = new Map();
  /** A short name for a string's content, "<hash>-<length>", worked out once per string. */
  function contentId(str) {
    let id = ids.get(str);
    if (id === undefined) {
      id = `${hashString(str)}-${str.length}`;
      if (ids.size >= MAX_REMEMBERED) ids.clear();
      ids.set(str, id);
    }
    return id;
  }

  /** The case as text for hashing: its JSON without the stored hash, long strings replaced by their digest. */
  function contentText(data) {
    if (!data || typeof data !== "object") return String(data);
    const { [FIELD]: _ignored, ...rest } = data;
    return JSON.stringify(rest, (key, value) => (typeof value === "string" && value.length > LONG_STRING ? `\u0000${contentId(value)}` : value));
  }

  // Hash of the case's content, ignoring the stored hash field
  function compute(data) {
    return hashString(contentText(data));
  }

  // Recompute and store the hash; returns true when it changed
  function update(data) {
    if (!data || typeof data !== "object") return false;
    const next = compute(data);
    if (data[FIELD] === next) return false;
    data[FIELD] = next;
    return true;
  }

  // Display form: groups of four digits, e.g. "1a2b-3c4d-5e6f-70"
  function format(hash) {
    return String(hash || "").match(/.{1,4}/g)?.join("-") || "";
  }

  return { FIELD, LONG_STRING, hashString, contentId, contentText, compute, update, format };
});
