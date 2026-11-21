// Function Module: statuteTagHtml
// Renders a §[...] citation as a statute tag, with a source link when the library knows the citation.
// `escapedTag` is the already-escaped text found between the brackets.
window.statuteTagHtml = function statuteTagHtml(escapedTag) {
  const plain = String(escapedTag)
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&amp;/g, "&");
  const entry = window.LawReferences && window.LawReferences.findByTag(plain, window.caseData);
  const safeSource = entry && /^https?:\/\//i.test(entry.source || "") ? esc(entry.source) : "";
  const link = safeSource
    ? ` <a class="statute-source" href="${safeSource}" target="_blank" rel="noopener noreferrer" title="Open source for this citation">source</a>`
    : "";
  const titleAttr = entry && entry.title ? ` title="${esc(entry.title)}"` : "";
  return `<span class="statute-tag"${titleAttr}>§ ${escapedTag}${link}</span>`;
};
