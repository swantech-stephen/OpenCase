// Function Module: saveInlineEdit
window.saveInlineEdit = function saveInlineEdit(category, index) {
  if (category === 'facts') {
    const val = document.getElementById("edit-fact-val")?.value.trim();
    if (val) caseData.facts[index] = val;
  } else if (category === 'relief') {
    const val = document.getElementById("edit-relief-val")?.value.trim();
    caseData.relief = val || "";
  }
   else if (category === 'timeline') {
  const dateEl = document.getElementById("edit-tl-date");
    const eventEl = document.getElementById("edit-tl-event");
    const statusEl = document.getElementById("edit-tl-status");
    const responseEl = document.getElementById("edit-tl-response");
    const sideEl = document.getElementById("edit-tl-side");
    const before = caseData.timeline[index];

    // Keep what the form doesn't show (the case board's uid, cited locations, a deemed-admitted date…)
    caseData.timeline[index] = {
      ...(before || {}),
      servedBy: PartySide.normalizeSide(sideEl?.value, PartySide.sideOf(before, caseData.partyRole)),
      date: dateEl ? dateEl.value.trim() : "",
      event: eventEl.value.trim(),
      status: statusEl ? statusEl.value : "Pending",
      response: responseEl ? responseEl.value.trim() : "",
      filed: document.getElementById("edit-tl-filed") ? document.getElementById("edit-tl-filed").checked : Boolean(before?.filed),
      servedOn: DiscoveryResponse.parseDate(document.getElementById("edit-tl-served")?.value)
    };
    const location = document.getElementById("edit-tl-location")?.value.trim() ?? before?.location ?? "";
    if (location) caseData.timeline[index].location = location;
    else delete caseData.timeline[index].location;
    const extendedEl = document.getElementById("edit-tl-served-extended");
    if (extendedEl) {
      const day = DiscoveryResponse.parseDate(extendedEl.value);
      if (day) caseData.timeline[index].extendedTo = day; else delete caseData.timeline[index].extendedTo;
    }
    if (caseData.timeline[index].status !== "Admitted") delete caseData.timeline[index].deemedAdmitted;
    const kindEl = document.getElementById("edit-tl-kind");
    if (kindEl) FactKind.setKind(caseData.timeline[index], kindEl.value);

  editingState = null;
  renderTimeline();
} else if (category === 'exhibits') {
    const userDesc = document.getElementById("edit-ex-userDesc")?.value.trim();
    const desc = document.getElementById("edit-ex-desc")?.value.trim();
    const attorneyNotes = document.getElementById("edit-ex-attdesc")?.value.trim();

    // relevance is set by the AI analysis and has no field in this form, so leave it alone
    const ex = CaseDocs.exhibits(caseData)[index];
    if (ex) {
      ex.userDescription = userDesc || "";
      ex.description = desc || "";
      ex.attorneyDescription = attorneyNotes || "";
    }
  } else if (category === 'discoveryFiles') {
    // The discovery document edit form (render-discovery-docs.js); its Save used to do nothing
    const doc = CaseDocs.discovery(caseData)[index];
    if (doc) {
      doc.userDescription = document.getElementById("edit-disc-userDesc")?.value.trim() || "";
      doc.attorneyDescription = document.getElementById("edit-disc-attdesc")?.value.trim() || "";
      doc.description = document.getElementById("edit-disc-desc")?.value.trim() || "";
    }
  }

  editingState = null;
  renderAll();
   
}
