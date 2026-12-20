// Function Module: parseModelJSON
// The JSON in an AI reply, read and repaired by ModelJSON (model-json.js): thinking, prose and code fences
// around it, trailing commas, line breaks inside strings, curly quotes, comments, and a reply cut off mid-list.
window.parseModelJSON = function parseModelJSON(fullContent) {
  return ModelJSON.parse(fullContent);
};

/**
 * Reads a reply's JSON and checks it against the request's schema (#556). Fixable slips are repaired; a
 * reply that still doesn't fit throws a bad-JSON error that carries a field-by-field note for the retry and
 * the repaired reading as a fallback. Counts each outcome in window.aiJsonStats for AI settings.
 */
window.readModelReply = function readModelReply(content, responseFormat, model = "") {
  const stats = window.aiJsonStats || (window.aiJsonStats = {});
  const s = stats[model || "(model)"] || (stats[model || "(model)"] = { replies: 0, repaired: 0, askedAgain: 0, unreadable: 0 });
  s.replies++;
  let value;
  try { value = parseModelJSON(String(content || "")); } catch (err) {
    s.unreadable++;
    const e = new Error(`The AI's reply wasn't valid JSON (${err.message}).`);
    e.badJson = true;
    e.reply = content;
    throw e;
  }
  const schema = ModelJSON.schemaOf(responseFormat);
  if (!schema) return value;
  const r = ModelJSON.check(value, schema);
  if (r.repairs.length) s.repaired++;
  if (!r.problems.length) return r.value;
  s.askedAgain++;
  const e = new Error(`The AI's reply didn't match what was asked for (${r.problems[0]}).`);
  e.badJson = true;
  e.reply = content;
  e.schemaNote = ModelJSON.schemaNote(r.problems);
  e.fallback = r.value;
  throw e;
};

/** AI settings: how well each model's replies fit since SuperSuit was opened (#556) */
window.aiJsonStatsHtml = function aiJsonStatsHtml() {
  const rows = Object.entries(window.aiJsonStats || {}).filter(([, s]) => s.replies);
  if (!rows.length) return "";
  const e = v => String(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  return `<p class="panel-hint"><strong>Replies since SuperSuit opened:</strong> ${rows.map(([m, s]) =>
    `${e(m)}: ${s.replies} repl${s.replies === 1 ? "y" : "ies"}, ${s.repaired} fixed automatically, ${s.askedAgain} asked again, ${s.unreadable} unreadable`).join("; ")}. A small model that is often asked again may do better with a shorter task or a larger model.</p>`;
};
