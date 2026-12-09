// Function Module: recordServiceDate (issue #123)
/**
 * After a certificate of service for our own requests, offers to record its date as the served date on those
 * requests that have none, so the other side's response deadline counts from it. Responses, productions and
 * privilege logs start no deadline, so nothing is recorded for them.
 */
window.recordServiceDate = async function recordServiceDate(inputs) {
  const list = DocTemplates.serviceList(inputs);
  const day = DiscoveryResponse.parseDate(inputs.servedOn);
  if (!list || !day) return 0;
  const items = PartySide.filterBySide(caseData[list] || [], "ours", caseData.partyRole).filter(item => !item.servedOn);
  if (!items.length) return 0;
  const plural = DocTemplates.SERVED_DOCUMENTS.find(d => d.list === list).label.replace(/^Our /, "");
  const what = items.length === 1 ? plural.replace(/^interrogatories$/, "interrogatory").replace(/^requests/, "request") : plural;
  const ok = await confirmDialog({
    title: "Record the service date?",
    message: `Record ${DocTemplates.longDate(day)} as the served date on your ${items.length} ${what} without one? The other side's response deadline then counts from it. Requests that already have a served date are left alone.`,
    confirmLabel: "Record date"
  });
  if (!ok) return 0;
  items.forEach(item => { item.servedOn = day; });
  saveCaseState();
  renderAll();
  notify(`Recorded the service date on ${items.length} ${what}.`, "success");
  return items.length;
};
