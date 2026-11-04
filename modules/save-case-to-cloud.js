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

  const res = await fetch('/api/case/save', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ caseData: compressedData, isCompressed: true })
  });

  const result = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(result.error || `Save failed (HTTP ${res.status})`);
  markCloudSynced();
}
