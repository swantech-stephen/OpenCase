// Function Module: answerReadWarnings
window.answerReadWarnings = function answerReadWarnings(result, unreadable, isDefense, hasComplaint) {
  const warnings = [];
  if (unreadable.pages.length) {
    const list = unreadable.pages.map(n => `Pg ${n}`).join(", ");
    warnings.push(`No text could be read from ${list}.${unreadable.reason ? ` ${unreadable.reason}` : ""}`);
  }
  if (result.failures.length) {
    const spans = result.failures.map(f => (f.chunk.pageFrom === f.chunk.pageTo ? `Pg ${f.chunk.pageFrom}` : `Pg ${f.chunk.pageFrom}–${f.chunk.pageTo}`)).join(", ");
    warnings.push(`Part of the answer (${spans}) couldn't be read: ${result.failures[0].error.message}`);
  }
  const unmatched = (result.paragraphs && result.paragraphs.unmatched) || [];
  if (unmatched.length) {
    const list = unmatched.slice(0, 12).map(n => `¶${n}`).join(", ") + (unmatched.length > 12 ? ` and ${unmatched.length - 12} more` : "");
    warnings.push(hasComplaint
      ? `The answer responds to ${list} of the complaint, but no chronology fact is marked with ${unmatched.length === 1 ? "that paragraph" : "those paragraphs"}. Use Ingest on the complaint to add or link them, then read the answer again.`
      : `The answer responds to ${list} of the complaint by number. Upload the complaint (as evidence, then change its category to Complaint) and use its Ingest button, so these can be matched to the right facts.`);
  }
  if (isDefense) warnings.push("Counts were left alone: as the defendant, the counts are the plaintiff's claims and the answer field holds your own answer.");
  return warnings;
}
