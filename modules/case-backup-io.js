// Function Module: full case backup and restore (issue #177). The pure parts are in case-backup.js.

// Download the case with every original file as one .opencase.zip
window.exportCaseBackup = async function exportCaseBackup() {
  if (typeof fflate === "undefined") { notify("The zip library didn't load. Check your connection and try again.", "error"); return; }
  flushActiveDraft();
  updateCaseHash();
  const originals = CaseBackup.originalsOf(caseData);
  const files = {};
  const included = new Map();
  let failed = 0;
  for (let i = 0; i < originals.length; i++) {
    const o = originals[i];
    notify(`Backing up original ${i + 1} of ${originals.length}…`, "info");
    try {
      if (IS_DEMO) throw new Error("demo");
      const res = await fetch(`${ORIGINALS_URL}/${encodeURIComponent(o.id)}`, { credentials: "same-origin" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const sha256 = window.crypto?.subtle
        ? [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map(b => b.toString(16).padStart(2, "0")).join("")
        : (o.sha256 || null);
      files[CaseBackup.pathOf(o)] = [bytes, { level: 0 }];
      included.set(o.id, { size: bytes.length, sha256 });
    } catch (err) {
      failed++;
    }
  }
  const manifest = CaseBackup.manifest(caseData, included);
  files[CaseBackup.MANIFEST_FILE] = fflate.strToU8(JSON.stringify(manifest, null, 2));
  files[CaseBackup.CASE_FILE] = fflate.strToU8(JSON.stringify(caseData));
  const zip = fflate.zipSync(files, { level: 6 });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([zip], { type: "application/zip" }));
  a.download = CaseBackup.fileName(caseData);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  const kept = originals.length - failed;
  notify(failed
    ? `Backup downloaded with ${kept} of ${originals.length} original files; ${failed} couldn't be fetched and are listed as missing in manifest.json.`
    : `Backup downloaded: the case and ${kept} original file${kept === 1 ? "" : "s"}.`, failed ? "error" : "success");
  return { originals: originals.length, included: kept, failed };
};

// Restore a .opencase.zip: upload its originals to this server, re-link the pages to them, and load the case
window.importCaseBackup = async function importCaseBackup(file) {
  try {
    if (typeof fflate === "undefined") throw new Error("the zip library didn't load");
    const entries = fflate.unzipSync(new Uint8Array(await file.arrayBuffer()));
    const manifest = CaseBackup.check(JSON.parse(fflate.strFromU8(entries[CaseBackup.MANIFEST_FILE] || new Uint8Array())));
    const caseBytes = entries[CaseBackup.CASE_FILE];
    if (!caseBytes) throw new Error("the backup has no case.json");
    const restored = JSON.parse(fflate.strFromU8(caseBytes));
    const listed = manifest.originals.filter(o => !o.missing);
    const ok = await confirmDialog({
      title: "Restore this backup?",
      message: `This replaces the case in this browser with "${file.name}"${listed.length ? ` and uploads its ${listed.length} original file${listed.length === 1 ? "" : "s"} to this server` : ""}. The case you have open now is kept in History.`,
      confirmLabel: "Restore"
    });
    if (!ok) return false;

    const idMap = new Map();
    const problems = [];
    for (let i = 0; i < manifest.originals.length; i++) {
      const o = manifest.originals[i];
      if (o.missing) { problems.push(`${o.name || o.id} (not in the backup)`); continue; }
      const bytes = entries[o.path];
      if (!bytes) { idMap.set(o.id, null); problems.push(`${o.name} (file missing from the zip)`); continue; }
      const blob = new File([bytes], o.name || "file", { type: o.type || "application/octet-stream", lastModified: o.lastModified || Date.now() });
      if (o.sha256 && window.crypto?.subtle) {
        const got = await sha256Hex(blob);
        if (got && got !== o.sha256) { idMap.set(o.id, null); problems.push(`${o.name} (checksum doesn't match)`); continue; }
      }
      if (IS_DEMO) continue; // nothing is uploaded in the demo; the pages keep their old links
      notify(`Restoring original ${i + 1} of ${manifest.originals.length}…`, "info");
      const stored = await storeOriginal(blob);
      if (stored) idMap.set(o.id, stored);
      else { idMap.set(o.id, null); problems.push(`${o.name} (upload failed)`); }
    }
    CaseBackup.remap(restored, idMap);
    if (!processCaseData(restored, file.name)) return false;
    saveCaseState();
    if (problems.length) notify(`Restored, but ${problems.length} original file${problems.length === 1 ? "" : "s"} couldn't be: ${problems.join("; ")}. Their pages are kept.`, "error");
    return true;
  } catch (err) {
    notify(`Couldn't restore that backup: ${err.message}`, "error");
    return false;
  }
};
