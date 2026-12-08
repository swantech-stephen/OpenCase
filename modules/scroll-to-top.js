// Function Module: scrollToTop
// Adds a floating "scroll to top" button to each scrollable panel. The button lives in a
// zero-height sticky anchor appended to the panel container itself, so re-rendering the
// panel's contents never removes it and it never adds scroll height.
window.scrollToTop = function scrollToTop(panel) {
  if (!panel || typeof panel.scrollTo !== "function") return;
  const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  panel.scrollTo({ top: 0, behavior: ScrollTopMath.scrollTopBehavior(reduce) });
};

window.initScrollToTop = function initScrollToTop() {
  const panels = [
    { selector: "#sidebar-left", label: "Scroll documents panel to top" },
    { selector: "#workspace", label: "Scroll workspace to top" },
    { selector: "#sidebar-right", label: "Scroll chat and activity panel to top" }
  ];
  panels.forEach(({ selector, label }) => {
    const panel = document.querySelector(selector);
    if (!panel || panel.querySelector(":scope > .scroll-top-anchor")) return;

    const anchor = document.createElement("div");
    anchor.className = "scroll-top-anchor";
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn-scroll-top is-hidden";
    btn.setAttribute("aria-label", label);
    btn.title = "Scroll to top";
    btn.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg>';
    btn.tabIndex = -1;

    const update = () => {
      const show = ScrollTopMath.shouldShowScrollTop(panel.scrollTop);
      btn.classList.toggle("is-hidden", !show);
      btn.tabIndex = show ? 0 : -1;
    };
    panel.addEventListener("scroll", update, { passive: true });
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      window.scrollToTop(panel);
    });
    anchor.appendChild(btn);
    panel.appendChild(anchor);
    update();
  });
};

// Modules load deferred, so the panels already exist; run once the DOM is ready.
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", window.initScrollToTop);
else window.initScrollToTop();
