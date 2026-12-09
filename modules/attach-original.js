// Function Module: attachOriginal, attachOriginals (issue #116)
// Exhibits uploaded before originals were kept have only page images and text, so they can only be produced as
// rebuilt PDFs. These attach the original file afterwards: one exhibit at a time, or many files matched to their
// exhibits by SHA-256 and file name. The file is checked against the exhibit first (OriginalMatch.check).

/** The facts used to check a file: { name, sha256, pageCount (PDFs only) } */
window.originalFileFacts = async function originalFileFacts(file) {
  let pageCount = null;
  if (/\.pdf$/i.test(file.name) && typeof pdfjsLib !== "undefined") {
    try { pageCount = (await pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise).numPages; } catch { pageCount = null; }
  }
  return { name: file.name, sha256: await sha256Hex(file).catch(() => ""), pageCount };
};

const pickFiles = multiple => new Promise(resolve => {
  const input = document.createElement("input");
  input.type = "file";
  input.multiple = multiple;
  input.addEventListener("change", () => resolve([...input.files]), { once: true });
  input.click();
});

/** Stores `file` as exhibit `exIdx`'s original. With `confirmProblems`, a file that doesn't fit is asked about. */
window.attachOriginalTo = async function attachOriginalTo(exIdx, file, { confirmProblems = true, quiet = false } = {}) {
  const ex = CaseDocs.exhibits(caseData)[exIdx];
  if (!ex) return false;
  if (originalsOf(ex).length) { if (!quiet) notify(`${ex.id} already has its original.`, "info"); return false; }
  const facts = await originalFileFacts(file);
  const verdict = OriginalMatch.check(OriginalMatch.describe(ex, exIdx), facts);
  if (!verdict.fits && confirmProblems) {
    const ok = await openDialog({
      title: "This file may not be the original",
      message: `${file.name} doesn't match ${ex.id}: ${verdict.problems.join("; ")}. Attach it anyway?`,
      actions: [{ label: "Cancel", value: "cancel" }, { label: "Attach anyway", value: "attach", variant: "primary" }]
    });
    if (ok !== "attach") return false;
  }
  const original = await storeOriginal(file);
  if (!original) return false;
  ex.pages.forEach(p => { if (!p.original) p.original = { ...original }; });
  const metadata = await readFileMetadata(file, original).catch(() => null);
  if (metadata) { metadataRefs.set(file, metadata); addMetadataToExhibit(ex, file); }
  logAI("Original Attached", `${ex.id}: ${file.name}${verdict.how ? ` (matched by ${verdict.how === "hash" ? "SHA-256" : "file name"})` : ""}`);
  saveCaseState();
  renderAll();
  if (!quiet) notify(`Attached ${file.name} to ${ex.id} as its original. It will be produced as the original file.`, "success");
  return true;
};

/** Pick a file for one exhibit */
window.attachOriginal = async function attachOriginal(exIdx) {
  const [file] = await pickFiles(false);
  if (file) return attachOriginalTo(exIdx, file);
  return false;
};

/** Pick many files: each is matched to an exhibit without an original, and the matches are confirmed in one list */
window.attachOriginals = async function attachOriginals() {
  if (!OriginalMatch.needing(caseData).length) { notify("Every exhibit already has its original.", "info"); return 0; }
  const files = await pickFiles(true);
  if (!files.length) return 0;
  const facts = await Promise.all(files.map(originalFileFacts));
  const rows = OriginalMatch.matchFiles(caseData, facts);
  const box = document.createElement("div");
  box.className = "attach-originals";
  box.innerHTML = rows.map((r, i) => `
    <label class="production-row">
      <input type="checkbox" data-row="${i}" ${r.exhibit != null && !r.problems.length ? "checked" : ""} ${r.exhibit == null ? "disabled" : ""}>
      <span class="production-label">${esc(files[i].name)}</span>
      <span class="production-file">${r.exhibit == null ? "No exhibit without an original matches it" : `→ ${esc(r.label)} (same ${r.how === "hash" ? "SHA-256" : "file name"})${r.problems.length ? `: ${esc(r.problems.join("; "))}` : ""}`}</span>
    </label>`).join("");
  const choice = await openDialog({
    title: "Attach originals",
    message: "Tick the matches to attach. Unticked files are left out.",
    content: box,
    actions: [{ label: "Cancel", value: "cancel" }, { label: "Attach", value: "attach", variant: "primary" }]
  });
  if (choice !== "attach") return 0;
  let done = 0;
  for (const cb of box.querySelectorAll("input[data-row]:checked")) {
    const i = Number(cb.dataset.row);
    if (await attachOriginalTo(rows[i].exhibit, files[i], { confirmProblems: false, quiet: true })) done++;
  }
  notify(`Attached ${done} original${done === 1 ? "" : "s"}.`, done ? "success" : "info");
  return done;
};
