// Function Module: setDeadlineService, setComplaintServed (issue #273)
// The two things that start or change a deadline clock: how the other side's papers were served on us, and when
// the complaint was served (for our answer). The Deadlines dialog and the agent's set_service tool both call these.

/**
 * Sets how papers were served for the discovery items at `indexes` of `kind` ("interrogatories",
 * "documentRequests", "timeline"); `servedOn` ("YYYY-MM-DD") sets their served date too when given.
 * Returns how many items changed.
 */
window.setDeadlineService = function setDeadlineService(kind, indexes, { method, servedOn } = {}) {
  const list = Array.isArray(caseData[kind]) ? caseData[kind] : [];
  const day = servedOn ? DeadlineRules.isoOf(servedOn) : "";
  let changed = 0;
  for (const i of indexes) {
    const item = list[i];
    if (!item) continue;
    if (method !== undefined) {
      const m = DeadlineRules.METHOD_IDS.includes(method) ? method : "";
      if ((item.serviceMethod || "") !== m) { if (m) item.serviceMethod = m; else delete item.serviceMethod; changed++; }
    }
    if (day && item.servedOn !== day) { item.servedOn = day; changed++; }
  }
  return changed;
};

/** Records when the complaint was served on us, whether our answer is filed, and any extension. Returns true if anything changed. */
window.setComplaintServed = function setComplaintServed({ servedOn, answerFiled, extendedTo } = {}) {
  caseData.caseInfo = caseData.caseInfo || {};
  const info = caseData.caseInfo;
  const before = JSON.stringify([info.complaintServedOn, info.answerFiled, info.answerExtendedTo]);
  if (servedOn !== undefined) info.complaintServedOn = DeadlineRules.isoOf(servedOn);
  if (answerFiled !== undefined) info.answerFiled = !!answerFiled;
  if (extendedTo !== undefined) info.answerExtendedTo = DeadlineRules.isoOf(extendedTo);
  return before !== JSON.stringify([info.complaintServedOn, info.answerFiled, info.answerExtendedTo]);
};
