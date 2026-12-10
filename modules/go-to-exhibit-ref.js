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

  // A moment of a recording ("Exhibit 7, 04:31", issue #213) opens the player at that second
  if (target.time != null && target.kind === "exhibit" && target.page != null) {
    window.pendingMediaSeek = target.time;
    openPageViewer("exhibit", target.index, target.page);
    return;
  }

  // The document list may be filtered to another category (see render-document-list.js)
  showDocumentKind(target.kind, target.index);

  const card = document.querySelector(`.exhibit-card[data-ref-kind="${target.kind}"][data-ref-index="${target.index}"]`);
  const toggle = card && card.querySelector(':scope > .exhibit-card-head > .collapse-toggle[aria-expanded="false"]');
  if (toggle) setCollapseOpen(toggle.dataset.collapseId, true);
  fillLazyPagesIn(card); // large cases draw page cards only as they near the screen (issue #179)
  const pageCard = card && target.page != null ? card.querySelector(`.page-card[data-ref-page="${target.page}"]`) : null;
  const el = pageCard || card;
  if (!el) {
    notify(`Couldn't show "${tag}" right now.`, "error");
    return;
  }

  const calm = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  revealInWorkspace(el);
  // In a large case, cards above the target take their real height only as they're drawn (issue #179), so a
  // smooth scroll can stop short: jump instead, then correct once the cards on the way have settled
  const large = lazyPagesActive();
  el.scrollIntoView({ block: "center", behavior: calm || large ? "auto" : "smooth" });
  if (large) {
    const settle = () => {
      const r = el.getBoundingClientRect();
      if (el.isConnected && (r.bottom < 0 || r.top > window.innerHeight)) el.scrollIntoView({ block: "center" });
    };
    requestAnimationFrame(() => requestAnimationFrame(settle));
    setTimeout(settle, 300);
    setTimeout(settle, 800);
  }
  el.classList.remove("action-highlight");
  void el.offsetWidth; // restart the highlight when the same tag is clicked twice
  el.classList.add("action-highlight");
  clearTimeout(el.highlightTimer);
  el.highlightTimer = setTimeout(() => el.classList.remove("action-highlight"), 2600);
}
