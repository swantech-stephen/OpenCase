// Function Module: saveCaseToCloud
window.saveCaseToCloud = async function saveCaseToCloud({ onProgress = null } = {}) {
  // Page images go first, each only once (#1340); the case itself then holds a reference in place of each
  const { record, images } = cloudCaseRecord();
  await sendCloudImages(images, { onProgress });
  const cleanJsonText = JSON.stringify(record);
  const compressedData = await compressString(cleanJsonText);
  const mb = n => (n / 1024 / 1024).toFixed(n > 10 * 1024 * 1024 ? 0 : 1);

  const send = (force) => fetch('/api/case/save', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ caseData: compressedData, isCompressed: true, baseVersion: cloudVersion, force, caseOwner: caseAccess ? caseAccess.ownerId : undefined })
  });

  let res = await send(false);
  let result = await res.json().catch(() => ({}));
  // An image the server no longer holds (it clears out ones no saved copy uses): send those, then save again
  if (res.status === 409 && Array.isArray(result.missingImages)) {
    await sendCloudImages(images, { only: result.missingImages, onProgress });
    res = await send(false);
    result = await res.json().catch(() => ({}));
  }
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
      return saveCaseToCloud({ onProgress });
    }
    res = await send(true);
    result = await res.json().catch(() => ({}));
  }
  // Too large for the server to take: say how large, what it is made of and what still holds the case
  if (res.status === 413) {
    throw new Error(`this case is ${mb(compressedData.length)} MB to send without its page images${result.limitMb ? `, and the server takes up to ${result.limitMb} MB` : ", more than the server takes"}. ` +
      `It is still saved in this browser, and Download full backup keeps a full copy in a file.` +
      `${result.limitMb ? " Whoever runs the server can raise the limit (OPENCASE_MAX_CASE_MB)." : ""}`);
  }
  if (!res.ok) throw new Error(result.error || `Save failed (HTTP ${res.status})`);
  cloudVersion = Number(result.version) || null;
  markCloudSynced();
  return true;
}
