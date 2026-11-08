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

    caseData.timeline[index] = {
      servedBy: PartySide.normalizeSide(sideEl?.value, PartySide.sideOf(before, caseData.partyRole)),
      date: dateEl ? dateEl.value.trim() : "",
      event: eventEl.value.trim(),
      status: statusEl ? statusEl.value : "Pending",
      response: responseEl ? responseEl.value.trim() : "",
      filed: document.getElementById("edit-tl-filed") ? document.getElementById("edit-tl-filed").checked : Boolean(before?.filed),
      servedOn: DiscoveryResponse.parseDate(document.getElementById("edit-tl-served")?.value)
    };

  editingState = null;
  renderTimeline();
} else if (category === 'exhibits') {
    const userDesc = document.getElementById("edit-ex-userDesc")?.value.trim();
    const desc = document.getElementById("edit-ex-desc")?.value.trim();
    const attorneyNotes = document.getElementById("edit-ex-attdesc")?.value.trim();

    // relevance is set by the AI analysis and has no field in this form, so leave it alone
    if (caseData.exhibits[index]) {
      caseData.exhibits[index].userDescription = userDesc || "";
      caseData.exhibits[index].description = desc || "";
      caseData.exhibits[index].attorneyDescription = attorneyNotes || "";
    }
  }

  editingState = null;
  renderAll();
   
}
