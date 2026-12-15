// Function Module: addTimelineItem
window.addTimelineItem = function addTimelineItem() {
  const dateEl = document.getElementById("new-tl-date");
  const eventEl = document.getElementById("new-tl-event");
  const statusEl = document.getElementById("new-tl-status");
  const responseEl = document.getElementById("new-tl-response");
  const sideEl = document.getElementById("new-tl-side");

  if (!dateEl || !eventEl) return;

  const dateVal = dateEl.value.trim();
  const kindVal = document.getElementById("new-tl-kind")?.value || "";
  const bigEl = document.getElementById("new-tl-testimony");
  const eventVal = (kindVal === "testimony" && bigEl ? bigEl.value : eventEl.value).trim();
  const statusVal = statusEl ? statusEl.value : "Pending";
  const responseVal = responseEl ? responseEl.value.trim() : "";

  if (!eventVal) {
    notify("Describe what happened before adding the event.", "error");
    revealInWorkspace(kindVal === "testimony" && bigEl ? bigEl : eventEl).focus();
    return;
  }

  if (!caseData.timeline) caseData.timeline = [];

  caseData.timeline.push({
    date: dateVal,
    event: eventVal,
    status: statusVal,
    response: responseVal,
    servedBy: PartySide.normalizeSide(sideEl?.value, PartySide.defaultSide("timeline", caseData.partyRole, "manual")),
    servedOn: DiscoveryResponse.parseDate(document.getElementById("new-tl-served")?.value)
  });

  FactKind.setKind(caseData.timeline[caseData.timeline.length - 1], kindVal);

  renderTimeline();
}
