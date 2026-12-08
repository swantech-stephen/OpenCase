// Function Module: caseHasContent
window.caseHasContent = function caseHasContent() {
  const info = caseData.caseInfo || {};
  return CaseDocs.exhibits(caseData).length > 0
    || (CaseDocs.answer(caseData)?.pages || []).length > 0
    || (caseData.timeline || []).length > 0
    || (caseData.drafts || []).length > 0
    || Object.keys(DISCOVERY_SETS).some(kind => (caseData[kind] || []).length > 0)
    || (caseData.counts || []).length > 0
    || (Array.isArray(caseData.relief) ? caseData.relief.length > 0 : Boolean(caseData.relief))
    || ['plaintiff', 'defendant', 'county', 'caseNumber', 'judge'].some(field => info[field]);
}
