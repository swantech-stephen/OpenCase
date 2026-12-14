// Case details: a line under the court fields saying where the court's rules come from, and which values were
// entered from memory and haven't been checked against the rule text yet (issue #315).
window.rulesNoteHtml = function rulesNoteHtml(j) {
  if (!j) return "";
  const esc = window.esc || (s => String(s == null ? "" : s));
  const cov = Jurisdictions.coverage(j);
  const unchecked = cov.filter(c => c.status === "unchecked").map(c => c.label.toLowerCase());
  const missing = cov.filter(c => c.status === "missing").map(c => c.label.toLowerCase());
  const src = (j.sources || [])[0];
  const link = src ? `<a href="${esc(src)}" target="_blank" rel="noopener">${esc(j.rules.name || "the rules")}</a>` : esc(j.rules.name || "the rules");
  const parts = [`Deadlines and limits for ${esc(j.name)} come from ${link}.`];
  if (unchecked.length) parts.push(`Not yet checked against the rule text: ${esc(unchecked.join(", "))}. Check those before relying on them.`);
  if (missing.length) parts.push(`Not on record: ${esc(missing.join(", "))}.`);
  return `<p class="panel-hint rules-note" id="rulesNote">${parts.join(" ")}</p>`;
};
