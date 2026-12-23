// Function Module: normalizeCaseData
window.normalizeCaseData = function normalizeCaseData() {
  migrateClaimToCounts();

  // Older cases kept exhibits, the answer and discovery files in three lists; they become tagged documents
  // (issue #82). Single-file exhibits from before multi-page exhibits get their page first.
  migrateExhibitsToGroupedFormat();
  CaseDocs.migrate(caseData);
  // Lasting keys and Bates numbers are set here, not while drawing: a render that wrote them would change a pop-out
  // window's copy of the case, and it would save its older copy over an edit made in the main window.
  (Array.isArray(caseData.documents) ? caseData.documents : []).forEach(d => { if (d && typeof d === "object") ProductionExport.keyOf(d); });
  if (window.BatesNumbering) BatesNumbering.updateCaseBates(caseData);
  if (!Array.isArray(caseData.chatMessages)) caseData.chatMessages = [];
  Damages.state(caseData);

  // The side is stored in capitals ("PLAINTIFF" / "DEFENDANT"); an imported file may spell it otherwise
  caseData.partyRole = String(caseData.partyRole || "").trim().toUpperCase() === "DEFENDANT" ? "DEFENDANT" : "PLAINTIFF";

  if (!caseData.caseInfo) caseData.caseInfo = {};
  const info = caseData.caseInfo;
  // Cases saved before filing-party mode were all built for self-represented litigants;
  // an empty one gets the same default as a brand-new case
  if (!info.filingParty) info.filingParty = caseHasContent() ? FILING_PARTY.SELF : FILING_PARTY.REPRESENTED;
  // Cases saved before jurisdictions existed were all Georgia. A known one is kept as its id ("ga" -> "GA"), since
  // features compare the saved value with "GA" and the like.
  info.jurisdiction = Jurisdictions.get(info.jurisdiction).id;
  if (!info.courtType) info.courtType = Jurisdictions.get(info.jurisdiction).defaultCourtType;
  if (info.courtDistrict == null) info.courtDistrict = "";

  if (!Array.isArray(caseData.timeline)) caseData.timeline = [];
  // The incident journal is part of Testify now: its entries become notes, each with its old id and fingerprint
  if (Testify.takeJournal(caseData)) setTimeout(() => window.testifyHashMoved?.(), 0);
  caseData.timeline.forEach(item => {
    // Blank dates used to be stored as the word "Undated", which leaked into pleadings
    if (item && typeof item === "object" && item.date === "Undated") item.date = "";
  });

  Object.keys(DISCOVERY_SETS).forEach(kind => {
    const items = Array.isArray(caseData[kind]) ? caseData[kind] : [];
    caseData[kind] = items
      .filter(item => item && typeof item === "object")
      .map(item => {
        // Everything else on the item stays: the exhibits linked to a request for production, their pages, the
        // agent's suggestions and rejections, extensions and the rest. Rebuilding only the fields below used to
        // drop them on every reload.
        const { number, ...rest } = item;
        return {
        ...rest,
        id: item.id || newDiscoveryId(),
        text: String(item.text ?? ""),
        response: String(item.response ?? ""),
        servedBy: item.servedBy,
        status: item.status,
        servedOn: DiscoveryResponse.parseDate(item.servedOn),
        filed: Boolean(item.filed), // the "Filed" lock has to survive a reload
        // The number it was served with (issue #112); without it every reload renumbers by position
        ...(Number.isInteger(Number(number)) && Number(number) > 0 ? { number: Number(number) } : {})
        };
      });
  });

  // Saved case law (see precedent-search.js)
  caseData.precedents = PrecedentSearch.normalizeSaved(caseData.precedents);

  // Every count, timeline item and discovery item says which side served it; older cases get defaults
  PartySide.migrateCaseData(caseData);

  // Exhibit page annotations (highlights, boxes, pen strokes, notes): cases saved before they existed have none
  if (window.PageAnnotations) {
    CaseDocs.exhibits(caseData).forEach(ex => PageAnnotations.normalizePages(ex?.pages));
  }

  // The single shared pleading becomes the first entry in the documents list
  if (!Array.isArray(caseData.drafts)) caseData.drafts = [];
  if (caseData.pleading?.html && caseData.drafts.length === 0) {
    const savedAt = caseData.pleading.lastSaved || new Date().toISOString();
    caseData.drafts.push({ id: newDraftId(), type: "pleading", title: "Saved document", html: caseData.pleading.html, createdAt: savedAt, updatedAt: savedAt });
  }
  delete caseData.pleading;
}
