// Function Module: fetchCloudCasePayload
window.fetchCloudCasePayload = async function fetchCloudCasePayload() {
  const res = await fetch('/api/case/load');
  const result = await res.json().catch(() => ({}));
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(result.error || `Load failed (HTTP ${res.status})`);
  return result.isCompressed ? decompressString(result.caseData) : result.caseData;
}
