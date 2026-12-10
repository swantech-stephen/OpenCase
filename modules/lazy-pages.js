// Function Module: lazyPagesActive, lazyPagesAttrs, fillLazyPages, fillLazyPagesIn
// Large cases (issue #179): with thousands of pages, drawing every page card made each render build ~100,000
// elements. Above LAZY_PAGES_FROM pages, an exhibit's card is drawn with an empty pages area of about the right
// height, and its page cards are filled in when it comes near the screen, or when something needs one of them.
window.LAZY_PAGES_FROM = 400;

window.lazyPagesActive = function lazyPagesActive() {
  const total = CaseDocs.exhibits(caseData).reduce((n, ex) => n + (ex.pages || []).length, 0);
  return total >= window.LAZY_PAGES_FROM;
};

window.lazyPagesAttrs = function lazyPagesAttrs(kind, docIdx, pageCount) {
  return `data-lazy-pages="${kind}:${docIdx}" style="min-height: ${pageCount * 220}px"`;
};

function fillOne(el) {
  if (!el.dataset.lazyPages) return;
  const [kind, docIdx] = el.dataset.lazyPages.split(":");
  const ex = kind === "exhibit" ? CaseDocs.exhibits(caseData)[Number(docIdx)] : null;
  delete el.dataset.lazyPages;
  el.style.minHeight = "";
  if (!ex) return;
  el.innerHTML = exhibitPagesHtml(ex, Number(docIdx));
  hydratePageImages(el);
}

let lazyPagesObserver = null;

/** Watches every empty pages area under root and fills each one as it nears the screen. */
window.fillLazyPages = function fillLazyPages(root) {
  if (!root) return;
  const areas = root.querySelectorAll("[data-lazy-pages]");
  if (!areas.length) return;
  if (typeof IntersectionObserver !== "function") return areas.forEach(fillOne);
  if (!lazyPagesObserver) {
    lazyPagesObserver = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        lazyPagesObserver.unobserve(entry.target);
        if (entry.target.isConnected) fillOne(entry.target);
      }
    }, { rootMargin: "1500px 0px" });
  }
  areas.forEach(el => lazyPagesObserver.observe(el));
};

/** Fills the pages of one card straight away: for jumping to a page, searching and the like. */
window.fillLazyPagesIn = function fillLazyPagesIn(card) {
  if (!card) return;
  if (card.dataset && card.dataset.lazyPages) fillOne(card);
  card.querySelectorAll("[data-lazy-pages]").forEach(fillOne);
};
