// Function Module: caseHistoryKey, loadCaseHistory, recordCaseHistory, checkpointCase, holdCaseHistory,
// releaseCaseHistory, undoCaseChange, restoreCaseVersion, renderUndoButton
// Undo and History in the browser (issue #94). CaseHistory (case-history.js) decides what is recorded; this file
// keeps it in IndexedDB next to the case and restores versions. History is about the case: the chat thread is a
// log, so chat-only changes record nothing and a restore keeps the current chat.

window.caseHistoryKey = () => `${caseStorageKey}:opencase-history`;

/** The case's hash for History, leaving out the chat thread */
// The chat and Case memory notes still waiting for Keep (#451) are conversation, not changes to the case
window.caseHistoryHash = data => CaseHash.compute({ ...data, chatMessages: [], ...(Array.isArray(data.caseMemory) ? { caseMemory: data.caseMemory.filter(n => n && n.status !== "pending") } : {}) });

// Each version is stored under its own key, and the list (caseHistoryKey) holds only what the History window shows.
// All versions in one item passed what a browser stores in one piece (about 130 MB) after a few edits to a large
// case, and saving then failed; it also kept every version in memory and rewrote all of them on each save.
const CASE_HISTORY_BUDGET = 200e6;   // characters of stored versions per case; the newest three are always kept
window.caseHistoryEntryKey = entry => `${caseHistoryKey()}:${entry.key}`;
var caseHistoryWarned = false;

/** Gives a new entry its key, its image references and its size, stores its record, and lets go of it in memory */
async function storeCaseHistoryEntry(entry) {
  entry.key = `${entry.at}-${String(entry.hash).slice(0, 8)}`;
  entry.refs = CaseImageStore.refsIn(entry.record);
  entry.bytes = JSON.stringify(entry.record).length;
  await idbKeyval.set(caseHistoryEntryKey(entry), entry.record);
  delete entry.record;
}
const writeCaseHistoryIndex = () => idbKeyval.set(caseHistoryKey(), { v: 2, entries: CaseHistory.toIndex(caseHistory) });

window.loadCaseHistory = async function loadCaseHistory() {
  let stored = null;
  try { stored = await idbKeyval.get(caseHistoryKey()); } catch (err) { console.warn("Could not read case history:", err); }
  if (Array.isArray(stored)) {
    // Saved the old way, every version in one list: each moves to its own key
    caseHistory = CaseHistory.create(stored);
    try {
      for (const entry of caseHistory.entries) await storeCaseHistoryEntry(entry);
      CaseHistory.trim(caseHistory, CASE_HISTORY_BUDGET);
      await writeCaseHistoryIndex();
    } catch (err) { console.warn("Could not move case history:", err); caseHistory = CaseHistory.create(); }
  } else {
    caseHistory = CaseHistory.create(stored && Array.isArray(stored.entries) ? stored.entries : []);
  }
  renderUndoButton();
};

/** Called by every save with the record just written. A History that can't be stored never fails the save. */
window.recordCaseHistory = async function recordCaseHistory(record, hash) {
  if (!caseHistory) caseHistory = CaseHistory.create();
  const before = caseHistory.entries.slice();
  const entry = CaseHistory.observe(caseHistory, record, hash);
  if (entry) {
    try {
      await storeCaseHistoryEntry(entry);
      CaseHistory.trim(caseHistory, CASE_HISTORY_BUDGET);
      await writeCaseHistoryIndex();
    } catch (err) {
      // No room (or the version is too large to store): the case itself is saved; this version just can't be undone to
      console.warn("Could not store a History version:", err);
      caseHistory.entries = caseHistory.entries.filter(e => e !== entry);
      if (entry.key) { try { await idbKeyval.del(caseHistoryEntryKey(entry)); } catch {} }
      if (!caseHistoryWarned) { caseHistoryWarned = true; logAI("Warning", `History couldn't keep the version before this change (${err && err.message ? err.message : err}). The case itself is saved.`); }
    }
    const gone = before.filter(e => e.key && !caseHistory.entries.includes(e));
    if (gone.length) { try { await idbKeyval.delMany(gone.map(caseHistoryEntryKey)); } catch {} }
  }
  renderUndoButton();
};

/** Forgets every stored version of this case (signing out, clearing the case) */
window.deleteCaseHistoryFromBrowser = async function deleteCaseHistoryFromBrowser() {
  const prefix = `${caseHistoryKey()}:`;
  const keys = (await idbKeyval.keys()).filter(key => typeof key === "string" && key.startsWith(prefix));
  await idbKeyval.delMany([caseHistoryKey(), ...keys]);
};

/**
 * Forgets the earlier versions to free room in this browser (storage-room.js, #1342), with the page images only
 * they used. The case itself isn't changed. Returns { versions, bytes } of what went.
 */
window.clearCaseHistory = async function clearCaseHistory() {
  const entries = caseHistory ? caseHistory.entries : [];
  const gone = { versions: entries.length, bytes: entries.reduce((n, e) => n + (Number(e.bytes) || 0), 0) };
  await deleteCaseHistoryFromBrowser();
  caseHistory = CaseHistory.create();   // the next save starts History afresh, from the case as it is then
  // A save would delete these, but a save can't finish while the browser is full
  const used = new Set(CaseImageStore.refsIn(CaseImageStore.split(caseData, CaseHash.contentId).record));
  const unused = [...storedCaseImageRefs].filter(ref => !used.has(ref));
  if (unused.length) {
    await idbKeyval.delMany(unused.map(ref => `${caseStorageKey}:${ref}`));
    unused.forEach(ref => storedCaseImageRefs.delete(ref));
  }
  renderUndoButton();
  return gone;
};

/** Names the next change for History, for example checkpointCase("deleting Exhibit 2") */
window.checkpointCase = function checkpointCase(label) {
  if (caseHistory) CaseHistory.label(caseHistory, label);
};

/** While an agent run is going: everything it changes is one History entry */
window.holdCaseHistory = function holdCaseHistory(label) {
  if (!caseHistory) caseHistory = CaseHistory.create();
  CaseHistory.startHold(caseHistory, label);
};

/** Ends the hold. Returns true when the run changed the case. */
window.releaseCaseHistory = async function releaseCaseHistory() {
  if (!caseHistory) return false;
  const before = caseHistory.current?.hash;
  CaseHistory.endHold(caseHistory);
  // A case that isn't kept in this browser (the demo) has no History to add to, and nothing may be written for it
  if (!caseStorageKey) return false;
  // Save now, so the entry exists before the chat offers to undo it
  clearTimeout(saveCaseTimer);
  await writeCaseToBrowser();
  renderSaveStatus();
  return Boolean(before && caseHistory.current?.hash !== before);
};

/** Puts back History entry `index` (the newest one for Undo) */
window.restoreCaseVersion = async function restoreCaseVersion(index, how = "restore") {
  const entry = caseHistory?.entries[index];
  if (!entry) return false;
  let record = entry.record;
  if (!record && entry.key) { try { record = await idbKeyval.get(caseHistoryEntryKey(entry)); } catch { record = null; } }
  if (!record) { notify("That version is no longer stored in this browser.", "error"); return false; }
  const { caseData: restored, missing } = await joinStoredCaseImages(record);
  CaseHistory.beginRestore(caseHistory, index, how === "undo" ? "an undo" : `restoring the ${historyTime(entry.at)} version`);
  restored.chatMessages = caseData.chatMessages; // the chat thread stays as it is
  caseData = restored;
  editingState = null;
  renderAllNow();
  saveCaseState();
  const what = how === "undo" ? `Undid ${entry.label}.` : `Restored the version from ${historyTime(entry.at)}, before ${entry.label}.`;
  notify(`${what}${missing ? ` ${missing} page image(s) were no longer stored in this browser.` : ""} The version you left is in History.`, "info");
  return true;
};

window.undoCaseChange = function undoCaseChange() {
  const index = caseHistory ? CaseHistory.undoTarget(caseHistory) : -1;
  if (index < 0) { notify("Nothing to undo.", "info"); return; }
  return restoreCaseVersion(index, "undo");
};

window.historyTime = function historyTime(ms) {
  const d = new Date(ms);
  const today = new Date().toDateString() === d.toDateString();
  return d.toLocaleString(uiLocale(), today ? { hour: "numeric", minute: "2-digit" } : { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
};

/** The Undo button in the header: enabled when there is something to undo, and says what */
window.renderUndoButton = function renderUndoButton() {
  const btn = document.getElementById("undoBtn");
  if (!btn) return;
  const index = caseHistory ? CaseHistory.undoTarget(caseHistory) : -1;
  btn.disabled = index < 0;
  btn.title = index < 0 ? "Nothing to undo" : `Undo ${caseHistory.entries[index].label} (Ctrl+Z)`;
};

/** "Undo the agent's changes" in the chat: restores the version from before that run */
window.undoAgentRun = function undoAgentRun(at) {
  // The demo keeps no History: its recorded run kept the case as it was, in memory (demo-agent-run.js)
  if (window.demoReplay && demoReplay.before && at === demoReplay.undoAt) return undoDemoAgentRun();
  const index = caseHistory ? caseHistory.entries.findIndex(e => e.at === at && e.kind !== "undo") : -1;
  if (index < 0) { notify("That version is no longer in History (it keeps the last 20 changes).", "info"); return; }
  return restoreCaseVersion(index, "undo");
};

/** More > History: earlier versions of the case, newest first, each with a Restore button */
window.openCaseHistory = async function openCaseHistory() {
  const entries = caseHistory ? caseHistory.entries.map((e, i) => ({ ...e, i })).reverse() : [];
  const content = document.createElement("div");
  content.className = "case-history";
  content.innerHTML = entries.length
    ? `<ol class="case-history-list">${entries.map(e => `
        <li class="case-history-row">
          <span class="case-history-text"><strong>${esc(historyTime(e.at))}</strong>: before ${esc(e.label)}
            <span class="muted case-history-hash" title="Case hash of that version">#${esc(String(e.hash).slice(0, 8))}</span></span>
          <button type="button" class="btn btn-action" data-index="${e.i}">Restore</button>
        </li>`).join("")}</ol>`
    : `<p class="muted">No earlier versions yet. Changes you make from now on are kept here (the last 20).</p>`;
  let chosen = null;
  content.addEventListener("click", ev => {
    const btn = ev.target.closest("button[data-index]");
    if (!btn) return;
    chosen = Number(btn.dataset.index);
    btn.closest("dialog")?.querySelector(".app-dialog-actions button")?.click();
  });
  await openDialog({
    title: "History",
    message: "Earlier versions of this case in this browser. Restoring one keeps the version you leave, so you can come back to it.",
    content,
    actions: [{ label: "Close", value: "close" }],
  });
  if (chosen !== null) await restoreCaseVersion(chosen);
};
