// Function Module: saveCaseToCloud
window.saveCaseToCloud = async function saveCaseToCloud() {
  const rawData = exportCaseJSON(true);

  // Convert the data URL string into plain text through a FileReader, exactly as a file download does
  const blob = await (await fetch(rawData)).blob();
  const cleanJsonText = await blob.text();

  console.log(`Original Size: ${(cleanJsonText.length / 1024 / 1024).toFixed(2)} MB`);

  // Compress the identical text that reader.readAsText produces
  const compressedData = await compressString(cleanJsonText);
  console.log(`Compressed Size: ${(compressedData.length / 1024 / 1024).toFixed(2)} MB`);

  const send = (force) => fetch('/api/case/save', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ caseData: compressedData, isCompressed: true, baseVersion: cloudVersion, force, caseOwner: caseAccess ? caseAccess.ownerId : undefined })
  });

  let res = await send(false);
  let result = await res.json().catch(() => ({}));
  // The cloud copy was saved from another device or browser since this one last synced (#130)
  if (res.status === 409 && result.conflict) {
    const when = result.cloudSavedAt ? new Date(CloudVersions.timeOf(result.cloudSavedAt)).toLocaleString() : "";
    const pick = await openDialog({
      title: "The cloud copy is newer",
      message: `The cloud copy was saved${when ? ` on ${when}` : ""} from another device, browser or person, after this case last synced with it. Merge adds their changes to yours and then saves (#201). Save anyway replaces their copy with this case; it's kept under File → Cloud versions, so you can get it back.`,
      actions: [
        { value: "merge", label: "Merge and save", variant: "primary" },
        { value: "force", label: "Save anyway" },
        { value: "cancel", label: "Cancel" },
      ],
    });
    if (!pick) return false;
    if (pick === "merge") {
      if (!(await mergeCloudChanges({ quiet: true }))) return false;
      return saveCaseToCloud();
    }
    res = await send(true);
    result = await res.json().catch(() => ({}));
  }
  if (!res.ok) throw new Error(result.error || `Save failed (HTTP ${res.status})`);
  cloudVersion = Number(result.version) || null;
  markCloudSynced();
  return true;
}
