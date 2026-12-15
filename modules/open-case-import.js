// Import from other tools (issue #320): the window that reads a docket download, a CSV export or a whole folder,
// shows what would be added, and adds only the ticked rows. The reading and adding is in case-import.js.
const ciEsc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
window.caseImportState = window.caseImportState || { files: [], folder: [] };

/** Reads docket/CSV files into the preview: [{ name, kind, items, error }] */
window.readImportFiles = async function readImportFiles(files) {
  const out = [];
  for (const file of [...files]) {
    const text = await file.text();
    const r = CaseImport.readFile(caseData, { name: file.name, text }, { roles: People.ROLES });
    r.items.forEach(i => { i.keep = !i.duplicate; });
    out.push({ name: file.name, ...r });
  }
  caseImportState.files = out;
  return out;
};

/** Adds the kept rows of every read file: { added, skipped } */
window.applyImportFiles = function applyImportFiles() {
  let added = 0, skipped = 0;
  const side = PartySide.normalizeSide("", PartySide.defaultSide("timeline", caseData.partyRole, "manual"));
  for (const f of caseImportState.files) {
    if (!f.kind) continue;
    const r = CaseImport.apply(caseData, f.kind, f.items, { side, people: People });
    added += r.added; skipped += r.skipped;
  }
  caseImportState.files = [];
  if (added) { saveCaseState(); renderAll(); }
  return { added, skipped };
};

/** Reads a folder's files into the preview, with their sub-folder tags and whether the case has them already */
window.readImportFolder = async function readImportFolder(files) {
  const out = [];
  for (const file of [...files]) {
    const path = file.webkitRelativePath || file.relativePath || file.name;
    if (CaseImport.skipFile(path)) continue;
    let sha256 = "", existing = null;
    try { sha256 = await sha256Hex(file); existing = DuplicateFiles.findByHash(caseData, sha256); } catch { /* read later */ }
    out.push({ file, path, tags: CaseImport.folderTags(path), size: file.size, duplicate: existing ? existing.label : "", keep: !existing });
  }
  caseImportState.folder = out;
  return out;
};

/** Adds the kept folder files as exhibits, each tagged with its sub-folders: the number added */
window.applyImportFolder = async function applyImportFolder({ onProgress } = {}) {
  const keep = caseImportState.folder.filter(f => f.keep);
  const hashes = new Set();
  let added = 0;
  for (const [i, f] of keep.entries()) {
    if (onProgress) onProgress(i, keep.length, f.path);
    let sha = "";
    try { sha = await sha256Hex(f.file); } catch { /* still add it */ }
    if (sha && hashes.has(sha)) continue; // the same file twice in the folder
    if (sha) hashes.add(sha);
    const before = new Set(CaseDocs.exhibits(caseData).map(x => journalExhibitUid(x)));
    await processUploadedFile(f.file, "exhibits");
    const fresh = CaseDocs.exhibits(caseData).filter(x => !before.has(journalExhibitUid(x)));
    for (const ex of fresh) {
      f.tags.forEach(t => CaseDocs.addTag(caseData, ex, t));
      if (!ex.importedFrom) ex.importedFrom = f.path;
    }
    added += fresh.length;
  }
  caseImportState.folder = [];
  if (typeof ocrAutoEnabled === "function" && ocrAutoEnabled() && OcrPages.pending(caseData).length) await ocrScannedPages({ quiet: true });
  saveCaseState();
  renderAll();
  return added;
};

function ciRowsHtml(f, fi) {
  if (f.error) return `<p class="ci-error">${ciEsc(f.error)}</p>`;
  const head = { docket: ["Date", "#", "Docket text"], people: ["Name", "Role", "Contact"], events: ["Date", "Event"], documents: ["Date", "Document"] }[f.kind];
  const cells = i => f.kind === "docket" ? [i.date, i.number, i.text] : f.kind === "people" ? [i.name, i.role, [i.organization, i.contact].filter(Boolean).join("; ")] : [i.date, i.event];
  const dupes = f.items.filter(i => i.duplicate).length;
  return `<p class="ci-summary"><strong>${ciEsc(f.name)}</strong>: ${f.items.length} ${ciEsc(CaseImport.KIND_LABEL[f.kind])}${dupes ? `, ${dupes} already in the case (unticked)` : ""}.</p>
    <div class="ci-table-wrap"><table class="ci-table"><thead><tr><th><span class="sr-only">Add</span></th>${head.map(h => `<th>${h}</th>`).join("")}<th></th></tr></thead><tbody>
    ${f.items.map((i, ii) => `<tr class="${i.duplicate ? "ci-dupe" : ""}"><td><input type="checkbox" data-ci-file="${fi}" data-ci-item="${ii}" ${i.keep ? "checked" : ""} aria-label="Add row ${ii + 1}"></td>${cells(i).map(c => `<td>${ciEsc(c)}</td>`).join("")}<td>${i.duplicate ? '<span class="ci-badge">Already in the case</span>' : ""}</td></tr>`).join("")}
    </tbody></table></div>`;
}

function ciFolderHtml(list) {
  if (!list.length) return `<p class="ci-error">No files were found in that folder.</p>`;
  const dupes = list.filter(f => f.duplicate).length;
  const tags = [...new Set(list.flatMap(f => f.tags))];
  return `<p class="ci-summary">${list.length} file${list.length === 1 ? "" : "s"}${tags.length ? `, tagged from their folders: ${tags.map(t => `<span class="ci-tag">#${ciEsc(t)}</span>`).join(" ")}` : ""}${dupes ? `. ${dupes} already in the case (unticked)` : ""}.</p>
    <div class="ci-table-wrap"><table class="ci-table"><thead><tr><th><span class="sr-only">Add</span></th><th>File</th><th>Tags</th><th></th></tr></thead><tbody>
    ${list.map((f, i) => `<tr class="${f.duplicate ? "ci-dupe" : ""}"><td><input type="checkbox" data-ci-folder="${i}" ${f.keep ? "checked" : ""} aria-label="Add ${ciEsc(f.path)}"></td><td>${ciEsc(f.path)}</td><td>${f.tags.map(t => `#${ciEsc(t)}`).join(" ")}</td><td>${f.duplicate ? `<span class="ci-badge">Same file as ${ciEsc(f.duplicate)}</span>` : ""}</td></tr>`).join("")}
    </tbody></table></div>`;
}

/** The Import window */
window.openCaseImport = function openCaseImport() {
  caseImportState.files = []; caseImportState.folder = [];
  const wrap = document.createElement("div");
  wrap.className = "case-import";
  wrap.innerHTML = `
    <p class="field-hint">Bring in what you already have. Nothing changes until you press Add, and rows already in the case start unticked.</p>
    <section class="ci-section">
      <h3>A docket or an export file</h3>
      <p class="field-hint">A docket page saved from PACER or your court's portal (File → Save page as, .html), docket text copied into a .txt file, or a CSV of contacts, events or a document index from another tool.</p>
      <button type="button" class="btn" data-ci="pick-files">Choose files…</button>
      <input type="file" id="ciFilesInput" hidden multiple accept=".html,.htm,.csv,.tsv,.txt">
      <div class="ci-preview" id="ciFilesPreview"></div>
      <button type="button" class="btn btn-primary" data-ci="add-files" hidden>Add the ticked rows</button>
    </section>
    <section class="ci-section">
      <h3>A folder of files</h3>
      <p class="field-hint">Every file becomes an exhibit, tagged with the folders it was in: Medical/Bills/x.pdf is tagged #Medical and #Bills. The original files are kept with their fingerprints.</p>
      <button type="button" class="btn" data-ci="pick-folder">Choose a folder…</button>
      <input type="file" id="ciFolderInput" hidden webkitdirectory multiple>
      <div class="ci-preview" id="ciFolderPreview"></div>
      <button type="button" class="btn btn-primary" data-ci="add-folder" hidden>Add the ticked files</button>
    </section>
    <p class="ci-status" role="status" aria-live="polite"></p>`;
  const $ = sel => wrap.querySelector(sel);
  const status = msg => { $(".ci-status").textContent = msg; };

  $("#ciFilesInput").addEventListener("change", async e => {
    const files = e.target.files;
    if (!files?.length) return;
    status("Reading…");
    const list = await readImportFiles(files);
    $("#ciFilesPreview").innerHTML = list.map(ciRowsHtml).join("");
    $('[data-ci="add-files"]').hidden = !list.some(f => f.kind);
    status("");
    e.target.value = "";
  });
  $("#ciFolderInput").addEventListener("change", async e => {
    const files = e.target.files;
    if (!files?.length) return;
    status(`Checking ${files.length} file${files.length === 1 ? "" : "s"} against the case…`);
    const list = await readImportFolder(files);
    $("#ciFolderPreview").innerHTML = ciFolderHtml(list);
    $('[data-ci="add-folder"]').hidden = !list.length;
    status("");
    e.target.value = "";
  });
  wrap.addEventListener("change", e => {
    const t = e.target;
    if (t.dataset.ciFile != null) caseImportState.files[t.dataset.ciFile].items[t.dataset.ciItem].keep = t.checked;
    if (t.dataset.ciFolder != null) caseImportState.folder[t.dataset.ciFolder].keep = t.checked;
  });
  wrap.addEventListener("click", async e => {
    const b = e.target.closest("[data-ci]");
    if (!b) return;
    const what = b.dataset.ci;
    if (what === "pick-files") $("#ciFilesInput").click();
    if (what === "pick-folder") $("#ciFolderInput").click();
    if (what === "add-files") {
      const r = applyImportFiles();
      $("#ciFilesPreview").innerHTML = "";
      b.hidden = true;
      status(`Added ${r.added}${r.skipped ? `; ${r.skipped} skipped as already in the case` : ""}.`);
      notify(`Imported ${r.added} item${r.added === 1 ? "" : "s"}.`, "success");
    }
    if (what === "add-folder") {
      b.disabled = true;
      const n = await applyImportFolder({ onProgress: (i, total, path) => status(`Adding ${i + 1} of ${total}: ${path}`) });
      $("#ciFolderPreview").innerHTML = "";
      b.hidden = true; b.disabled = false;
      status(`Added ${n} exhibit${n === 1 ? "" : "s"}.`);
      notify(`Imported ${n} file${n === 1 ? "" : "s"} as exhibits.`, "success");
    }
  });
  openDialog({ title: "Import from other tools", content: wrap, actions: [{ label: "Close", value: "close" }] });
};
