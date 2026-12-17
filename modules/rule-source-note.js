// Function Module: the "federal rules shown" note (#772). Wraps a dialog's content with a note at the top when the
// case is in a state whose rules the feature doesn't have. Logic in rule-source.js.
window.withRuleSourceNote = function withRuleSourceNote(content, supported = ["US", "GA"]) {
  const text = RuleSource.note(caseData, supported);
  if (!text) return content;
  const box = document.createElement("div");
  box.className = "rule-source-wrap";
  const p = document.createElement("p");
  p.className = "rule-source-note";
  p.setAttribute("role", "note");
  p.textContent = text;
  box.append(p, content);
  return box;
};
