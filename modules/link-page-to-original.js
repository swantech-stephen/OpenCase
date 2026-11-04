// Function Module: linkPageToOriginal
window.linkPageToOriginal = function linkPageToOriginal(file, pagePayload) {
  const original = originalRefs.get(file);
  if (original) pagePayload.original = { ...original };
}
