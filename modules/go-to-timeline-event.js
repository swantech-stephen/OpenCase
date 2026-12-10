// Function Module: goToTimelineEvent
// Scrolls to an event in the chronology and highlights it, for the Show link on a chat agent's step (issue #80).
window.goToTimelineEvent = function goToTimelineEvent(index) {
  if (!caseData.timeline?.[index]) {
    notify("That event is no longer in the chronology.", "error");
    return;
  }
  // The chronology may be filtered to one side
  if ((sideFilters.timeline || "all") !== "all") setSideFilter("timeline", "all");

  const el = document.querySelector(`#timelineList .timeline-item[data-timeline-index="${index}"]`);
  if (!el) {
    notify("Couldn't show that event right now.", "error");
    return;
  }
  const calm = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  revealInWorkspace(el);
  el.scrollIntoView({ block: "center", behavior: calm ? "auto" : "smooth" });
  el.classList.remove("action-highlight");
  void el.offsetWidth; // restart the highlight when the same link is clicked twice
  el.classList.add("action-highlight");
  clearTimeout(el.highlightTimer);
  el.highlightTimer = setTimeout(() => el.classList.remove("action-highlight"), 2600);
};
