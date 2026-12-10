// Function Module: preflightDocument
window.preflightDocument = async function preflightDocument(ctx, docName, { needsCaseNumber = false, needsClaim = false, needsRelief = false, extra = [] } = {}) {
  const missing = [];
  if (!ctx.plaintiff) missing.push({ label: "Plaintiff", field: "info-plaintiff" });
  if (!ctx.defendant) missing.push({ label: "Defendant", field: "info-defendant" });
  if (!ctx.countyName) missing.push({ label: ctx.jurisdiction.locationLabel, field: "info-county" });
  if (needsCaseNumber && !ctx.caseNo) missing.push({ label: "Case / docket number", field: "info-caseNumber" });
  if (ctx.represented && !ctx.info.counselName) missing.push({ label: "Attorney name", field: "info-counselName" });
  if (ctx.represented && !ctx.info.counselBarNumber) missing.push({ label: ctx.jurisdiction.barLabel, field: "info-counselBarNumber" });
  if (needsClaim && !(caseData.counts || []).some(count => count.title || count.description.trim())) {
    missing.push({ label: "At least one count", field: "new-count-title" });
  }
  const hasRelief = Array.isArray(caseData.relief) ? caseData.relief.length > 0 : Boolean((caseData.relief || "").trim());
  if (needsRelief && !hasRelief) missing.push({ label: "Prayer for relief", field: "edit-relief-val" });

  // Details a document template needs beyond the standard ones (see DocTemplates.missingFields)
  extra.forEach(item => missing.push(item));

  if (missing.length === 0) return true;

  const choice = await openDialog({
    title: `Some details are needed for the ${docName}`,
    message: `Fill these in first, so nothing in the document is made up:\n• ${missing.map(m => m.label).join("\n• ")}`,
    actions: [
      { label: "Cancel", value: "cancel" },
      { label: "Go to the first one", value: "go", variant: "primary" }
    ]
  });
  if (choice === "go") {
    const el = document.getElementById(missing[0].field);
    if (el) revealInWorkspace(el);
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
    el?.focus({ preventScroll: true });
  }
  return false;
}
