// Pure logic for the scroll-to-top panel buttons (shared with node tests).
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ScrollTopMath = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const SHOW_AFTER_PX = 120;

  function shouldShowScrollTop(scrollTop, threshold) {
    const limit = Number.isFinite(threshold) ? threshold : SHOW_AFTER_PX;
    return Number(scrollTop) > limit;
  }

  function scrollTopBehavior(prefersReducedMotion) {
    return prefersReducedMotion ? "auto" : "smooth";
  }

  return { SHOW_AFTER_PX, shouldShowScrollTop, scrollTopBehavior };
});
