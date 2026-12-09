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
    responded,
    extendedTo: item.extendedTo
  });
  const tone = info.state === "overdue" ? " is-overdue" : (info.state === "today" ? " is-soon" : "");
  // Their requests for admission are deemed admitted if that day passes (O.C.G.A. § 9-11-36(a)(2), issue #122)
  const deemed = kind === "admissions" && (info.state === "upcoming" || info.state === "today")
    ? " If unanswered by then, it is deemed admitted."
    : kind === "admissions" && info.state === "overdue" ? " It may already be deemed admitted." : "";
  return `<div class="deadline-line${tone}">${esc(DiscoveryResponse.deadlineText(info) + deemed)}</div>`;
}
