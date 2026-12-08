// Function Module: goToExhibitRef
/**
 * Scrolls to what an exhibit tag points at (see exhibit-ref.js) and highlights it, opening a collapsed exhibit
 * first. A page tag goes to that page's card; a document tag goes to the document's card.
 */
window.goToExhibitRef = function goToExhibitRef(tag) {
  const target = ExhibitRef.resolve(caseData, tag);
  if (!target) {
    notify(`Nothing in this case matches "${tag}".`, "error");
    return;
  }

  if (target.kind === "exhibit") {
    const ex = caseData.exhibits[target.index];
    if (ex && !collapseIsOpen("exhibit:" + ex.id, true)) setCollapseOpen("exhibit:" + ex.id, true);
  }

  const card = document.querySelector(`.exhibit-card[data-ref-kind="${target.kind}"][data-ref-index="${target.index}"]`);
  const pageCard = card && target.page != null ? card.querySelector(`.page-card[data-ref-page="${target.page}"]`) : null;
  const el = pageCard || card;
  if (!el) {
    notify(`Couldn't show "${tag}" right now.`, "error");
    return;
  }

  const calm = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView({ block: "center", behavior: calm ? "auto" : "smooth" });
  el.classList.remove("action-highlight");
  void el.offsetWidth; // restart the highlight when the same tag is clicked twice
  el.classList.add("action-highlight");
  clearTimeout(el.highlightTimer);
  el.highlightTimer = setTimeout(() => el.classList.remove("action-highlight"), 2600);
}
