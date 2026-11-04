// Function Module: sanitizeHTML
/**
 * First-pass cleanup for stored document HTML (drafts, imported cases): drops active
 * content and inline event handlers. A full sanitizer (DOMPurify) is planned.
 */
window.sanitizeHTML = function sanitizeHTML(html) {
  const doc = new DOMParser().parseFromString(`<body>${html || ""}</body>`, "text/html");
  doc.body.querySelectorAll("script, iframe, object, embed, link, meta, base, form").forEach(el => el.remove());
  doc.body.querySelectorAll("*").forEach(el => {
    [...el.attributes].forEach(attr => {
      const name = attr.name.toLowerCase();
      const value = attr.value.trim().toLowerCase();
      if (name.startsWith("on") || ((name === "href" || name === "src") && value.startsWith("javascript:"))) {
        el.removeAttribute(attr.name);
      }
    });
  });
  return doc.body.innerHTML;
}
