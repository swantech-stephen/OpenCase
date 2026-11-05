// Function Module: deadlineLineHtml
/**
 * One line under an item the other side served on us: the date served and when our response is due.
 * `kind` is "interrogatories", "documentRequests" or "admissions" (the timeline). Our own items get no line.
 */
window.deadlineLineHtml = function deadlineLineHtml(kind, item) {
  if (!PartySide.isTheirs(item, caseData.partyRole)) return "";
  const responded = !DiscoveryResponse.needsResponse(kind, DiscoveryResponse.statusOf(kind, item), item.response);
  const info = DiscoveryResponse.deadline({
    servedOn: item.servedOn,
    days: DiscoveryResponse.responseDays(caseData.caseInfo),
    responded
  });
  const tone = info.state === "overdue" ? " is-overdue" : (info.state === "today" ? " is-soon" : "");
  return `<div class="deadline-line${tone}">${esc(DiscoveryResponse.deadlineText(info))}</div>`;
}
