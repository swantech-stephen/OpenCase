// Function Module: originalDownloadButtons
window.originalDownloadButtons = function originalDownloadButtons(item) {
  const originals = originalsOf(item);
  return originals.map(orig => {
    const label = originals.length === 1 ? "Original" : orig.name;
    const detail = `${orig.name} · ${formatFileSize(orig.size)}${orig.sha256 ? ` · SHA-256 ${orig.sha256}` : ""}`;
    return `<a class="btn-action" href="${ORIGINALS_URL}/${encodeURIComponent(orig.id)}" download title="Download the original file: ${esc(detail)}">${icon("download")} ${esc(label)}</a>`;
  }).join("");
}
