// Function Module: responseBadge
/**
 * Whether an item has been responded to. `kind` is "counts", "timeline" or a discovery kind. The other side's
 * items that still need our response say so in plain words and stand out.
 */
window.responseBadge = function responseBadge(kind, item) {
  const theirs = PartySide.isTheirs(item, caseData.partyRole);
  if (PartySide.awaitingResponse(kind, item)) {
    if (theirs) return `<span class="badge badge-warning">Needs your response</span>`;
    const text = kind === "documentRequests" ? PartySide.discoveryStatusLabel(kind, "Pending") : TIMELINE_STATUS_LABELS.Pending;
    return `<span class="badge">${esc(text)}</span>`;
  }
  if (kind === "timeline") return statusBadge(item.status);
  if (kind === "counts") return `<span class="badge badge-success">Answered</span>`;
  const status = PartySide.normalizeDiscoveryStatus(kind, item.status, item.response);
  return `<span class="badge ${status === "Objection" ? "badge-warning" : "badge-success"}">${esc(PartySide.discoveryStatusLabel(kind, status))}</span>`;
}
