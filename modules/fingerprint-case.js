// Function Module: fingerprintCase, fingerprintCaseLegacy
// What the cloud copy is compared with to show "Saved to cloud" or "not in cloud yet". It is the case hash
// (case-hash.js), which leaves out caseHash itself and stays fast on large cases (issue #70).
window.fingerprintCase = function fingerprintCase(data) {
  return `v2:${CaseHash.compute(data)}`;
}

// The fingerprint saved by versions before issue #70, read only when a case is loaded: a browser copy that
// matched the cloud then still counts as in sync. It hashes the whole case, so it isn't used anywhere else.
window.fingerprintCaseLegacy = function fingerprintCaseLegacy(data) {
  const { caseHash: _derived, ...content } = data && typeof data === "object" ? data : { value: data };
  const str = JSON.stringify(content);
  let hash = 0x811c9dc5; // FNV-1a
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `${(hash >>> 0).toString(16)}:${str.length}`;
}
