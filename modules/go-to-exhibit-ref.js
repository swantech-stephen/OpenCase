// Function Module: goToExhibitRef
/**
 * Scrolls to what an exhibit tag points at (see exhibit-ref.js) and highlights it, opening a collapsed exhibit,
 * answer or discovery document first. A page tag goes to that page's card; a document tag goes to the document's card.
 */
window.goToExhibitRef = function goToExhibitRef(tag) {
  const target = ExhibitRef.resolve(caseData, tag);
  if (!target) {
    notify(`Nothing in this case matches "${tag}".`, "error");
    return;
  }

  // The document list may be filtered to another category (see render-document-list.js)
  showDocumentKind(target.kind, target.index);

  const card = document.querySelector(`.exhibit-card[data-ref-kind="${target.kind}"][data-ref-index="${target.index}"]`);
  const toggle = card && card.querySelector(':scope > .exhibit-card-head > .collapse-toggle[aria-expanded="false"]');
  if (toggle) setCollapseOpen(toggle.dataset.collapseId, true);
  const pageCard = card && target.page != null ? card.querySelector(`.page-card[data-ref-page="${target.page}"]`) : null;
  const el = pageCard || card;
  if (!el) {
    notify(`Couldn't show "${tag}" right now.`, "error");
    return;
  }

  const calm = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  revealInWorkspace(el);
  el.scrollIntoView({ block: "center", behavior: calm ? "auto" : "smooth" });
  el.classList.remove("action-highlight");
  void el.offsetWidth; // restart the highlight when the same tag is clicked twice
  el.classList.add("action-highlight");
  clearTimeout(el.highlightTimer);
  el.highlightTimer = setTimeout(() => el.classList.remove("action-highlight"), 2600);
}
