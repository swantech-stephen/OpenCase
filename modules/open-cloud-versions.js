// Function Module: openCloudVersions (issue #130)
// File → Cloud versions: the earlier cloud saves the server keeps (the newest ones, and one a day for a month).
// Loading one replaces the case in this browser; Save to cloud then makes it the current cloud copy.
window.openCloudVersions = async function openCloudVersions() {
  let versions;
  try {
    const res = await fetch("/api/case/versions", { credentials: "same-origin" });
    const result = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(result.error || `HTTP ${res.status}`);
    versions = result.versions || [];
  } catch (err) {
    notify(`Couldn't list the cloud versions: ${err.message}`, "error");
    return;
  }
  if (!versions.length) {
    notify("There are no earlier cloud versions yet. Each Save to cloud keeps the copy it replaces.", "info");
    return;
  }
  const when = v => new Date(CloudVersions.timeOf(v.savedAt)).toLocaleString(uiLocale());
  const size = v => (v.size > 1024 * 1024 ? `${(v.size / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(v.size / 1024))} KB`);
  const list = document.createElement("div");
  list.className = "cloud-versions";
  list.innerHTML = `
    <p class="muted">Each Save to cloud keeps the copy it replaces: the last ${CloudVersions.DEFAULT_KEEP} saves, and the last save of each day for ${CloudVersions.DEFAULT_DAYS} days. Loading one replaces the case in this browser; choose Save to cloud afterwards to make it the cloud copy again.</p>
    <ul class="cloud-versions-list">
      ${versions.map(v => `<li><span>${esc(when(v))} <span class="muted">· version ${Number(v.version) || 0} · ${esc(size(v))}</span></span> <button type="button" class="btn-action" data-version="${Number(v.id)}">Load</button></li>`).join("")}
    </ul>`;
  let picked = null;
  const dialogDone = openDialog({ title: "Cloud versions", content: list, actions: [{ label: "Close", value: "close" }] });
  list.addEventListener("click", ev => {
    const btn = ev.target.closest("[data-version]");
    if (!btn) return;
    picked = versions.find(v => String(v.id) === btn.dataset.version);
    btn.closest("dialog")?.close("load");
  });
  await dialogDone;
  if (!picked) return;

  if (hasUnsyncedChanges()) {
    const ok = await confirmDialog({
      title: "Replace this case with that version?",
      message: "This case has changes that aren't in the cloud. Loading an earlier version discards them.",
      confirmLabel: "Load version",
      danger: true
    });
    if (!ok) return;
  }
  try {
    const res = await fetch(`/api/case/versions/${picked.id}`, { credentials: "same-origin" });
    const result = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(result.error || `HTTP ${res.status}`);
    const payload = await cloudCaseWithImages(result.isCompressed ? await decompressString(result.caseData) : result.caseData);
    // Not marked as synced: the cloud copy is still the newer one until this is saved over it
    if (processCaseData(payload, `the cloud version from ${when(picked)}`)) {
      notify(`Loaded the cloud version from ${when(picked)}. Choose Save to cloud to make it the cloud copy.`, "success");
    }
  } catch (err) {
    notify(`Couldn't load that version: ${err.message}`, "error");
  }
};
