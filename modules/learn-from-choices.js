// Function Module: learnFromChoicesOn, setLearnFromChoices, learnFromChoicesHtml
// AI settings → Learn from my choices (issue #508): whether the user's earlier Accept and Dismiss decisions in this
// case go along as examples (feedback-memory.js), and how often each feature's suggestions were accepted.

window.learnFromChoicesOn = function learnFromChoicesOn() {
  try { return localStorage.getItem("opencase.learnFromChoices") !== "0"; } catch { return true; }
};
window.setLearnFromChoices = function setLearnFromChoices(on) {
  try { localStorage.setItem("opencase.learnFromChoices", on ? "1" : "0"); } catch { /* blocked: stays on */ }
};

/** The acceptance table for this case, or a line saying there's nothing yet */
window.learnFromChoicesHtml = function learnFromChoicesHtml() {
  const rows = FeedbackMemory.stats(caseData);
  if (!rows.length) return `<p class="panel-hint">No suggestions accepted or dismissed in this case yet.</p>`;
  return `<table class="ai-usage-table ai-learn-table"><thead><tr><th>Feature</th><th>Model</th><th>Accepted</th><th>Dismissed</th><th>Rate</th></tr></thead><tbody>
    ${rows.map(r => `<tr><td>${esc(r.label)}</td><td>${esc(r.model || "—")}</td><td>${r.accepted + r.edited}</td><td>${r.rejected}</td><td>${r.rate}%</td></tr>`).join("")}
  </tbody></table>
  <button type="button" class="btn btn-small" id="aiLearnForget">Forget this case's choices</button>`;
};
