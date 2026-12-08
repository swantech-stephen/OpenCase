// Function Module: readExhibitMetadata
window.readExhibitMetadata = async function readExhibitMetadata(exIndex) {
  const targets = exIndex === undefined
    ? CaseDocs.exhibits(caseData).filter(exhibitNeedsMetadata)
    : [CaseDocs.exhibits(caseData)[exIndex]].filter(Boolean);
  if (targets.length === 0) return;
  if (targets.every(ex => originalsOf(ex).length === 0)) {
    notify("This exhibit has no stored original file to read. Metadata is read from the original when a file is uploaded.", "error");
    return;
  }

  let read = 0;
  let failed = 0;
  for (const ex of targets) {
    for (const orig of originalsOf(ex)) {
      if (exIndex === undefined && findMetadataRecord(orig.id)) continue;
      try {
        const res = await fetch(`${ORIGINALS_URL}/${encodeURIComponent(orig.id)}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        setExhibitMetadata(ex, await ExhibitMetadata.extractMetadata(await res.blob(), orig));
        read++;
      } catch (err) {
        failed++;
        logAI("Metadata Not Read", `${orig.name}: ${err.message}`);
      }
    }
  }
  renderAll();
  if (failed) notify(`Couldn't download ${failed} original file${failed === 1 ? "" : "s"} to read. ${read ? `Read ${read}.` : ""}`.trim(), "error");
  else notify(`Read the metadata of ${read} file${read === 1 ? "" : "s"}.`);
}
