// Function Module: picking up other people's saves on a shared case (issue #201). Each presence check-in
// (case-access.js, every 30 seconds) says the cloud copy's version. When someone else has saved since this
// browser last synced: with no unsaved changes here, their copy loads straight away; otherwise the banner offers
// to merge (CaseMerge: what you changed since your last sync plus what they saved; where both changed the same
// thing, yours is kept and you're told where). Save to cloud offers the same merge when it finds a newer copy.
var caseSyncPending = null; // { version, lastSave } of a newer cloud copy waiting to be merged

/** Called with each presence check-in's answer */
window.caseSyncCheck = async function caseSyncCheck(presence) {
  const version = Number(presence && presence.version) || 0;
  if (!version || cloudVersion == null || version <= Number(cloudVersion)) {
    if (caseSyncPending) { caseSyncPending = null; renderCaseAccessBanner(); }
    return;
  }
  const last = presence.lastSave;
  if (!hasUnsyncedChanges()) {
    const payload = await fetchCloudCasePayload().catch(() => null);
    if (!payload) return;
    if (caseSyncApply(caseSyncParse(payload))) {
      caseSyncPending = null;
      notify(last && !last.byYou ? `Loaded ${last.email}'s changes: ${last.summary}` : "Loaded the newer cloud copy.", "success");
      renderCaseAccessBanner();
    }
    return;
  }
  caseSyncPending = { version, lastSave: last };
  renderCaseAccessBanner();
};

/** The banner line about a newer save, or "" */
window.caseSyncBannerHtml = function caseSyncBannerHtml() {
  if (!caseSyncPending) return "";
  const last = caseSyncPending.lastSave;
  const who = last && !last.byYou ? esc(last.email) : "Someone";
  return `<span class="case-sync-note">${who} saved${last ? `: ${esc(last.summary)}` : " a newer copy"}.</span>
    <button type="button" class="btn btn-small btn-primary" onclick="mergeCloudChanges()">Merge their changes</button>`;
};

function caseSyncParse(text) {
  if (text && typeof text === "object") return text;
  let s = String(text || "").trim();
  if (s.startsWith("data:")) s = decodeURIComponent(s.slice(s.indexOf(",") + 1));
  const out = JSON.parse(s);
  return typeof out === "string" ? caseSyncParse(out) : out;
}

// Brings a copy up to date the way a loaded case is, so a field normalizeCaseData adds doesn't look like a change
function caseSyncNormalize(data) {
  if (!data) return data;
  const keep = caseData;
  try { caseData = data; normalizeCaseData(); return caseData; } finally { caseData = keep; }
}

// Puts a case in place of the open one without the import's notices, and marks it as synced
function caseSyncApply(data) {
  if (!data || !CaseDocs.looksLikeCase(data)) return false;
  checkpointCase("loading someone else's save");
  caseData = data;
  normalizeCaseData();
  renderAll();
  markCloudSynced();
  return true;
}

async function caseSyncBase(version) {
  const res = await fetch("/api/case/versions");
  if (!res.ok) return null;
  const hit = ((await res.json()).versions || []).find(v => Number(v.version) === Number(version));
  if (!hit) return null;
  const one = await fetch(`/api/case/versions/${Number(hit.id)}`);
  if (!one.ok) return null;
  const out = await one.json();
  return caseSyncParse(await cloudCaseWithImages(out.isCompressed ? await decompressString(out.caseData) : out.caseData));
}

/** Merges the newer cloud copy into this one: returns true once merged (and not yet saved) */
window.mergeCloudChanges = async function mergeCloudChanges({ quiet = false } = {}) {
  flushActiveDraft();
  const baseVersion = cloudVersion;
  let theirs, base;
  try {
    theirs = caseSyncParse(await fetchCloudCasePayload()); // also moves cloudVersion to theirs
    base = await caseSyncBase(baseVersion);
  } catch (err) {
    notify(`Couldn't get the cloud copy: ${err.message}`, "error");
    return false;
  }
  if (!base) {
    // The copy you started from is no longer kept, so the changes can't be told apart
    cloudVersion = baseVersion;
    const pick = await openDialog({
      title: "Can't merge automatically",
      message: "The cloud copy this case last synced with is no longer kept, so your changes and theirs can't be told apart. You can load their copy (your unsaved changes are kept under Undo) or keep yours and save over theirs (theirs stays under File → Cloud versions).",
      actions: [{ value: "theirs", label: "Load their copy" }, { value: "cancel", label: "Keep mine" }],
    });
    if (pick !== "theirs") return false;
    cloudVersion = null;
    const payload = await fetchCloudCasePayload();
    caseSyncPending = null;
    return caseSyncApply(caseSyncParse(payload));
  }
  updateCaseHash();
  const mine = JSON.parse(JSON.stringify(caseData));
  const { merged, conflicts } = CaseMerge.merge(caseSyncNormalize(base), mine, caseSyncNormalize(JSON.parse(JSON.stringify(theirs))));
  const areas = CaseMerge.conflictAreas(conflicts).filter(k => k !== "caseHash");
  checkpointCase("merging someone else's save");
  caseData = merged;
  normalizeCaseData();
  updateCaseHash();
  // Synced with their copy: what's left unsaved is exactly your changes
  cloudSyncHash = fingerprintCase(caseSyncNormalize(JSON.parse(JSON.stringify(theirs))));
  saveCaseState();
  renderAll();
  caseSyncPending = null;
  renderCaseAccessBanner();
  if (!quiet || areas.length) {
    notify(areas.length
      ? `Merged their changes. You both changed ${areas.map(k => CaseMembers.NAMES[k] ? CaseMembers.NAMES[k][1] : k).join(", ")}; your version of those was kept. Save to cloud to share the result.`
      : "Merged their changes with yours. Save to cloud to share the result.", areas.length ? "info" : "success");
  }
  return true;
};
