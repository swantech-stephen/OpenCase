// Function Module: caseHistoryKey, loadCaseHistory, recordCaseHistory, checkpointCase, holdCaseHistory,
// releaseCaseHistory, undoCaseChange, restoreCaseVersion, renderUndoButton
// Undo and History in the browser (issue #94). CaseHistory (case-history.js) decides what is recorded; this file
// keeps it in IndexedDB next to the case and restores versions. History is about the case: the chat thread is a
// log, so chat-only changes record nothing and a restore keeps the current chat.

window.caseHistoryKey = () => `${caseStorageKey}:opencase-history`;

/** The case's hash for History, leaving out the chat thread */
// The chat and Case memory notes still waiting for Keep (#451) are conversation, not changes to the case
window.caseHistoryHash = data => CaseHash.compute({ ...data, chatMessages: [], ...(Array.isArray(data.caseMemory) ? { caseMemory: data.caseMemory.filter(n => n && n.status !== "pending") } : {}) });

window.loadCaseHistory = async function loadCaseHistory() {
  let stored = [];
  try { stored = (await idbKeyval.get(caseHistoryKey())) || []; } catch (err) { console.warn("Could not read case history:", err); }
  caseHistory = CaseHistory.create(stored);
  renderUndoButton();
};

/** Called by every save with the record just written */
window.recordCaseHistory = async function recordCaseHistory(record, hash) {
  if (!caseHistory) caseHistory = CaseHistory.create();
  const entry = CaseHistory.observe(caseHistory, record, hash);
  if (entry) await idbKeyval.set(caseHistoryKey(), CaseHistory.toStored(caseHistory));
  renderUndoButton();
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
  const { caseData: restored, missing } = await joinStoredCaseImages(entry.record);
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
