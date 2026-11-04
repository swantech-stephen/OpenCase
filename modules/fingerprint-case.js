// Function Module: fingerprintCase
window.fingerprintCase = function fingerprintCase(data) {
  const str = JSON.stringify(data);
  let hash = 0x811c9dc5; // FNV-1a
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `${(hash >>> 0).toString(16)}:${str.length}`;
}
