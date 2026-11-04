// Function Module: answerReadWarnings
window.answerReadWarnings = function answerReadWarnings(result, unreadable, isDefense) {
  const warnings = [];
  if (unreadable.pages.length) {
    const list = unreadable.pages.map(n => `Pg ${n}`).join(", ");
    warnings.push(`No text could be read from ${list}.${unreadable.reason ? ` ${unreadable.reason}` : ""}`);
  }
  if (result.failures.length) {
    const spans = result.failures.map(f => (f.chunk.pageFrom === f.chunk.pageTo ? `Pg ${f.chunk.pageFrom}` : `Pg ${f.chunk.pageFrom}–${f.chunk.pageTo}`)).join(", ");
    warnings.push(`Part of the answer (${spans}) couldn't be read: ${result.failures[0].error.message}`);
  }
  if (isDefense) warnings.push("Counts were left alone: as the defendant, the counts are the plaintiff's claims and the answer field holds your own answer.");
  return warnings;
}
