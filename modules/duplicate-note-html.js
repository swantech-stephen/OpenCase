// Function Module: duplicateNoteHtml, checkDuplicateUpload (issue #124)
// A note on a document card when it looks like a copy of another, and the question asked when a file already in
// the case is uploaded again. The matching is in duplicate-files.js.

window.duplicateNoteHtml = function duplicateNoteHtml(kind, index) {
  const copies = DuplicateFiles.copiesOf(caseData, kind, index, window.duplicateGroupsCache);
  if (!copies.length) return "";
  const links = copies.map(c => `<button type="button" class="link-button" onclick="goToExhibitRef(${esc(JSON.stringify(c.label))})">${esc(c.label)}</button>`).join(", ");
  const why = copies.every(c => c.reason === "same file") ? "the same file as" : copies.every(c => c.reason === "same text") ? "the same text as" : "a copy of";
  return `<p class="duplicate-note" role="note">${icon("info")} Possible duplicate: ${why} ${links}. If it is, delete one or move its pages into the other, so it isn't produced twice.</p>`;
};

/**
 * Before a file is added: if the case already has it (same SHA-256), ask. Resolves true to add it.
 * "Show the existing one" goes to it and skips the upload.
 */
window.checkDuplicateUpload = async function checkDuplicateUpload(file) {
  let sha256 = null;
  try { sha256 = await sha256Hex(file); } catch { return true; }
  const existing = DuplicateFiles.findByHash(caseData, sha256);
  if (!existing) return true;
  const choice = await openDialog({
    title: "This file is already in the case",
    message: `${file.name} is the same file as ${existing.label} (identical SHA-256). Adding it again makes a second copy, with its own Bates numbers, that would be produced twice.`,
    actions: [
      { label: "Show the existing one", value: "show" },
      { label: "Add anyway", value: "add" },
      { label: "Skip", value: "skip", variant: "primary" }
    ]
  });
  if (choice === "add") return true;
  if (choice === "show") goToExhibitRef(existing.label);
  return false;
};
