// Function Module: this browser's room for the case (#1342). Asks the browser how much room it has and to keep what
// it holds, says so plainly when a save fails, and shows it all when the save chip is pressed. Wording: browser-room.js.

/** { known, used, room, left, share, low, kept } for this browser, from what it reports */
window.browserRoom = async function browserRoom() {
  let estimate = null, persisted;
  try { if (navigator.storage && navigator.storage.estimate) estimate = await navigator.storage.estimate(); } catch { /* not told */ }
  try { if (navigator.storage && navigator.storage.persisted) persisted = await navigator.storage.persisted(); } catch { /* not told */ }
  return BrowserRoom.state(estimate, persisted);
};

/**
 * Asks the browser not to clear this site's storage on its own. Asked once a case has something in it, once per
 * page; some browsers ask the person, others decide by themselves.
 */
window.keepBrowserStorage = async function keepBrowserStorage() {
  if (browserKeepAsked || IS_DEMO || !caseHasContent()) return null;
  window.browserKeepAsked = true;
  try {
    if (!navigator.storage || !navigator.storage.persist) return null;
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch { return null; }
};

/** A save in this browser failed: remember why, and say so once (not on every keystroke that follows) */
window.caseSaveFailed = async function caseSaveFailed(error) {
  const first = !caseSaveProblem;
  window.caseSaveProblem = { error: { name: error && error.name, message: String((error && error.message) || error || "") }, at: Date.now() };
  const said = BrowserRoom.failure(caseSaveProblem.error, await browserRoom());
  const chip = document.getElementById("saveStatus");
  if (chip) chip.title = `${said.title}. Press for what to do.`;
  if (first) notify(said.toast, "error");
};

/** A save worked: if the one before it had failed, say it's saving again; warn once when room is nearly gone */
window.caseSaveWorked = async function caseSaveWorked() {
  if (caseSaveProblem) {
    window.caseSaveProblem = null;
    notify("Saving in this browser works again.", "success");
  }
  keepBrowserStorage();
  const room = await browserRoom();
  const chip = document.getElementById("saveStatus");
  if (chip && !caseSaveProblem) chip.title = BrowserRoom.chipTitle(room);
  const low = BrowserRoom.lowWarning(room);
  if (low && !browserRoomWarned) { window.browserRoomWarned = true; notify(low, "error"); }
};

/** Saves now and reports how it went, for the Try saving again button */
window.retryCaseSave = async function retryCaseSave() {
  clearTimeout(saveCaseTimer);
  try {
    await writeCaseToBrowser();
    renderSaveStatus();
    await caseSaveWorked();
    return true;
  } catch (err) {
    renderSaveStatus("error");
    await caseSaveFailed(err);
    return false;
  }
};

/** The save chip's window: where the case is saved, the room this browser has, and the ways out when a save failed */
window.openBrowserRoom = async function openBrowserRoom() {
  if (IS_DEMO) { notify("This is a demo. Changes last until you close or reload the page.", "info"); return; }
  const wrap = document.createElement("div");
  wrap.className = "browser-room";
  const signedIn = !window.isSharedReadOnly && !!document.getElementById("cloudSaveBtn") && !document.getElementById("cloudSaveBtn").disabled;
  const draw = async () => {
    const room = await browserRoom();
    const problem = caseSaveProblem ? BrowserRoom.failure(caseSaveProblem.error, room) : null;
    const inSync = fingerprintCase(caseData) === cloudSyncHash;
    const lines = problem ? problem.lines : [
      caseHasContent() ? "This case is saved in this browser as you work." : "There's nothing in this case to save yet.",
      BrowserRoom.roomLine(room)
    ];
    const cloud = !caseHasContent() ? "" : inSync
      ? `The cloud copy on this server matches${cloudSyncedAt ? ` (saved ${formatDateTime(cloudSyncedAt)})` : ""}.`
      : (cloudSyncedAt ? `The cloud copy on this server is older (saved ${formatDateTime(cloudSyncedAt)}).` : "There is no cloud copy on this server yet.");
    const kept = caseHistory ? caseHistory.entries : [];
    const ways = BrowserRoom.ways({ cloud: signedIn, history: { versions: kept.length, bytes: kept.reduce((n, e) => n + (Number(e.bytes) || 0), 0) } }).filter(w => problem || w.id !== "retry");
    wrap.innerHTML = `
      ${problem ? `<p class="br-problem" role="alert"><strong>${esc(problem.title)}.</strong></p>` : ""}
      ${lines.map(l => `<p>${esc(l)}</p>`).join("")}
      ${!problem && BrowserRoom.keptLine(room) ? `<p class="br-kept${room.kept ? "" : " is-not"}">${esc(BrowserRoom.keptLine(room))}</p>` : ""}
      ${room.known ? `<div class="br-meter${room.low ? " is-low" : ""}" role="img" aria-label="${Math.round(room.share * 100)}% of this browser's room used"><span style="width:${Math.max(1, Math.round(room.share * 100))}%"></span></div>` : ""}
      ${cloud ? `<p class="br-cloud">${esc(cloud)}</p>` : ""}
      <ul class="br-ways">${ways.map(w => `<li><button type="button" class="btn btn-sm${problem && w.id === "backup" ? " btn-primary" : ""}" data-br-way="${w.id}">${esc(w.label)}</button><span>${esc(w.why)}</span></li>`).join("")}</ul>
      <p class="br-said" aria-live="polite"></p>`;
  };
  await draw();
  wrap.addEventListener("click", async ev => {
    const b = ev.target.closest("[data-br-way]");
    if (!b) return;
    const way = b.dataset.brWay;
    b.disabled = true;
    try {
      if (way === "backup") await exportCaseBackup();
      else if (way === "cloud") { if (await saveCaseToCloud()) notify("Saved to the cloud.", "success"); }
      else if (way === "history") {
        const ok = await confirmDialog({ title: "Clear the earlier versions?", message: "Undo and History will have nothing to go back to until you make more changes. The case as it is now isn't changed.", confirmLabel: "Clear them", danger: true });
        if (ok) {
          const gone = await clearCaseHistory();
          const saved = caseSaveProblem ? await retryCaseSave() : true;
          await draw();
          wrap.querySelector(".br-said").textContent = `Cleared ${gone.versions} earlier version${gone.versions === 1 ? "" : "s"}${gone.bytes >= BrowserRoom.MB ? ` (${BrowserRoom.size(gone.bytes)})` : ""}.${caseSaveProblem ? " Still not saved; keep a copy with one of the buttons above." : saved ? " The case is saved in this browser." : ""}`;
          return;
        }
      }
      else if (way === "retry") { const ok = await retryCaseSave(); await draw(); wrap.querySelector(".br-said").textContent = ok ? "Saved in this browser." : "Still not saved. Keep a copy with one of the buttons above."; return; }
    } catch (err) {
      notify(`Couldn't do that: ${err.message}`, "error");
    }
    await draw();
  });
  await openDialog({ title: "Where this case is saved", content: wrap, actions: [{ label: "Close", value: "close" }] });
};
