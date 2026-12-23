// Function Module: a document's lasting id and its current label. A note, a visit or a claim keeps the uid of each
// document attached to it, which survives renumbering; the label ("Exhibit 4") is looked up when it is shown. The
// names date from the incident journal (#313), where these began; that journal is part of Testify now.

/** The uid a record keeps for a document (made the first time it is asked for) */
window.journalExhibitUid = ex => (ex.uid || (ex.uid = `ex-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`));

/** A document's current label ("Exhibit 4") from the uid a record keeps; "" when it is gone */
window.journalExhibitLabel = function journalExhibitLabel(uid) {
  const ex = CaseDocs.exhibits(caseData).find(x => x.uid === uid);
  return ex ? ex.id : "";
};
