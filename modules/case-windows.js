// Pop-out windows: the mock trial and the case board can open in their own browser window (for a second
// monitor) while you keep working on the case in the main one. Every window of the same case stays in step:
// after a window saves the case to this browser it says so on a BroadcastChannel, and the others reload it.
// Nothing leaves the computer.

window.CASE_WINDOW = new URLSearchParams(location.search).get("popout") || "";
const caseWindowId = `w${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
let caseWindowHash = null;      // the version of the case this window last saved or loaded
let caseWindowChannel = null;
const CASE_WINDOWS = {
  "mock-trial": { title: "Mock trial", open: () => openMockTrial(), render: () => window.renderMockTrial && renderMockTrial() },
  "case-board": { title: "Case board", open: () => openCaseBoard(), render: () => window.renderCaseBoard && renderCaseBoard() }
};

const caseWindowsChannel = () => {
  if (!caseWindowChannel && typeof BroadcastChannel === "function") {
    caseWindowChannel = new BroadcastChannel("opencase-case");
    caseWindowChannel.onmessage = ev => onCaseWindowMessage(ev.data || {});
  }
  return caseWindowChannel;
};

/** Pop-out windows need a saved case; the demo starts fresh in every window, so it has none */
window.canPopOut = function canPopOut() {
  return !IS_DEMO && typeof BroadcastChannel === "function" && !CASE_WINDOW;
};

/** The "Open in its own window" button for a panel's header ("" where it can't pop out) */
window.popOutButtonHtml = function popOutButtonHtml(kind, { disabled = false, why = "" } = {}) {
  if (!canPopOut()) return "";
  return `<button type="button" class="btn popout-btn" onclick="popOutWindow('${kind}')" ${disabled ? "disabled" : ""} title="${disabled ? why : "Open in a separate window, for example on another monitor, and keep working on the case here"}">⧉ Own window</button>`;
};

/** Opens `kind` in its own window and closes it here */
window.popOutWindow = function popOutWindow(kind) {
  const w = CASE_WINDOWS[kind];
  if (!w) return;
  caseWindowsChannel();
  // Save first, so the new window loads the case as it is now
  if (caseStateLoaded && caseStorageKey) writeCaseToBrowser().catch(() => {});
  const win = window.open(`${location.pathname}?popout=${kind}`, `opencase-${kind}`, "popup,width=1280,height=860");
  if (!win) { alert("Your browser blocked the new window. Allow pop-ups for this site and try again."); return; }
  if (kind === "mock-trial") closeMockTrial(); else closeCaseBoard();
};

/** Called after this window saved the case to the browser: tell the other windows */
window.announceCaseSaved = function announceCaseSaved(hash) {
  if (hash === caseWindowHash) return;
  caseWindowHash = hash;
  const ch = caseWindowsChannel();
  if (ch) ch.postMessage({ type: "saved", key: caseStorageKey, hash, from: caseWindowId });
};

/** Sends the main window to an item (a card's "open" from a popped-out board) */
window.caseWindowGoTo = function caseWindowGoTo(target) {
  const ch = caseWindowsChannel();
  if (ch) ch.postMessage({ type: "goto", key: caseStorageKey, target, from: caseWindowId });
  try { if (window.opener) window.opener.focus(); } catch { /* another origin or closed */ }
};

async function onCaseWindowMessage(msg) {
  if (msg.from === caseWindowId || msg.key !== caseStorageKey || !caseStateLoaded) return;
  if (msg.type === "saved" && msg.hash !== caseWindowHash) {
    const stored = await readCaseFromBrowser().catch(() => null);
    if (!stored || !CaseDocs.looksLikeCase(stored.caseData)) return;
    caseData = stored.caseData;
    cloudSyncHash = stored.cloudSyncHash ?? cloudSyncHash;
    cloudSyncedAt = stored.cloudSyncedAt ?? cloudSyncedAt;
    cloudVersion = stored.cloudVersion ?? cloudVersion;
    caseWindowHash = msg.hash;
    normalizeCaseData();
    renderAllNow();
    if (CASE_WINDOW) CASE_WINDOWS[CASE_WINDOW].render();
    else {
      if (document.body.classList.contains("case-board-open")) CASE_WINDOWS["case-board"].render();
      if (document.body.classList.contains("mock-trial-open") && !mockTrialUI.running) CASE_WINDOWS["mock-trial"].render();
    }
  } else if (msg.type === "goto" && !CASE_WINDOW) {
    const t = msg.target || {};
    window.focus();
    if (t.kind === "event") goToTimelineEvent(t.index);
    else if (t.kind === "exhibit") goToExhibitRef(t.id);
    else if (t.kind === "person") openPeople();
  }
}

/** In a pop-out window: once the case has loaded, show only that panel */
window.startCaseWindow = function startCaseWindow() {
  caseWindowsChannel();
  if (!CASE_WINDOW || !CASE_WINDOWS[CASE_WINDOW]) return;
  document.body.classList.add("popout-window");
  document.title = `${CASE_WINDOWS[CASE_WINDOW].title} · SuperSuit`;
  CASE_WINDOWS[CASE_WINDOW].open();
};

/** Close in a pop-out window closes the window */
window.closeCaseWindow = function closeCaseWindow() {
  if (!CASE_WINDOW) return false;
  if (caseStateLoaded && caseStorageKey) writeCaseToBrowser().finally(() => window.close());
  else window.close();
  return true;
};
