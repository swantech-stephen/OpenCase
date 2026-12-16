// Function Module: resuming AI jobs cut off by a reload (issue #507). Features write to the run journal
// (run-journal.js) when a long job starts and ends; what a previous page load left unfinished is listed in the
// Subagents panel with Resume and Discard. Each resumer presses the same button a person would, skipping the
// parts already finished.

window.runJournal = RunJournal.create({ storage: (() => { try { return window.localStorage || RunJournal.memoryStorage(); } catch { return RunJournal.memoryStorage(); } })() });
const rjCase = () => (typeof caseStorageKey === "string" && caseStorageKey ? caseStorageKey : "");
const rjOn = () => !!rjCase() && !(typeof IS_DEMO !== "undefined" && IS_DEMO);

/** A long job started: returns its journal uid (null on a demo or an unsaved case) */
window.journalBegin = function journalBegin(kind, args = {}, label = "") {
  return rjOn() ? runJournal.begin(rjCase(), { kind, args, label }) : null;
};
window.journalProgress = function journalProgress(uid, doneKey) { if (uid) runJournal.progress(uid, doneKey); };
window.journalEnd = function journalEnd(uid) { if (uid) runJournal.end(uid); };

/** How to pick each kind of job back up: the same function its button calls */
window.RUN_RESUMERS = {
  "find-response": e => resumeFindResponse(e.args),
  "check-filings": e => runFilingCheck({ kinds: e.args.kinds, skip: e.done }),
  "contradictions": () => findContradictions(null),
  "board-suggest": e => (CaseBoard.boardOf(caseData).cards.some(c => c.id === e.args.cardId) ? caseBoardSuggestConnections(e.args.cardId) : null)
};

/** Jobs a previous load of this case left unfinished that can be resumed */
window.interruptedRuns = function interruptedRuns() {
  return rjOn() ? runJournal.interrupted(rjCase()).filter(e => RUN_RESUMERS[e.kind]) : [];
};

/** Resumes one interrupted job (by uid) or all of them; returns how many started */
window.resumeInterruptedRuns = function resumeInterruptedRuns(uid = null) {
  const list = interruptedRuns().filter(e => !uid || e.uid === uid);
  let n = 0;
  for (const e of list) {
    const job = runJournal.take(e.uid);
    if (!job) continue;
    n++;
    Promise.resolve().then(() => RUN_RESUMERS[job.kind](job)).catch(err => notify(`Couldn't resume ${job.label}: ${err && err.message ? err.message : err}`, "error"));
  }
  renderSubagentPanel();
  return n;
};

window.discardInterruptedRuns = function discardInterruptedRuns(uid = null) {
  if (uid) runJournal.take(uid);
  else runJournal.discard(rjCase());
  renderSubagentPanel();
};

/** After the page loads: mention cut-off jobs (a night shift that is carrying on reruns its own) */
window.offerInterruptedRuns = function offerInterruptedRuns() {
  if (!rjOn()) return;
  if (caseData.nightShift && caseData.nightShift.active) { runJournal.discard(rjCase()); return; }
  const n = interruptedRuns().length;
  if (!n) return;
  notify(`${n} AI job${n === 1 ? " was" : "s were"} cut off when the page closed. Resume ${n === 1 ? "it" : "them"} from the Subagents panel.`, "info");
  renderSubagentPanel();
};
