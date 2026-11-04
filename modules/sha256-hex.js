// Function Module: sha256Hex
window.sha256Hex = async function sha256Hex(file) {
  // crypto.subtle only exists on https and localhost; the server hashes the upload either way
  if (!window.crypto?.subtle) return null;
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, "0")).join("");
}
