// Function Module: aiAutoRun (issue #105)
// Whether new uploads are read by the AI straight away. Off unless turned on in AI settings: the document's
// own buttons (Analyze, Read the answer, Find dates, Ingest) run the AI when you choose.
const AI_AUTO_RUN_KEY = "opencase.aiAutoRun";

window.aiAutoRunEnabled = function aiAutoRunEnabled() {
  try { return localStorage.getItem(AI_AUTO_RUN_KEY) === "1"; } catch { return false; }
};

window.setAiAutoRun = function setAiAutoRun(on) {
  try { localStorage.setItem(AI_AUTO_RUN_KEY, on ? "1" : "0"); } catch {}
};

/** True when uploads should go to the AI now: auto-run is on and a model is connected. */
window.shouldAutoRunAi = function shouldAutoRunAi() {
  return !!aiAvailable && aiAutoRunEnabled();
};
