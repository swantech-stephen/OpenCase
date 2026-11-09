// Function Module: storeOriginal
window.storeOriginal = async function storeOriginal(file) {
  if (IS_DEMO) return null; // nothing is uploaded in the demo
  try {
    const headers = {
      "Content-Type": "application/octet-stream",
      "X-File-Name": encodeURIComponent(file.name),
      "X-File-Type": file.type || "application/octet-stream",
      "X-File-Last-Modified": String(file.lastModified || "")
    };
    const sha256 = await sha256Hex(file);
    if (sha256) headers["X-File-Sha256"] = sha256;

    const res = await fetch(ORIGINALS_URL, { method: "POST", headers, body: file });
    const result = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(result.error || `Upload failed (HTTP ${res.status})`);
    return result.original;
  } catch (err) {
    logAI("Original Not Saved", `${file.name}: ${err.message}`);
    notify(`Couldn't keep the original of ${file.name}: ${err.message} The pages were still added.`, "error");
    return null;
  }
}
