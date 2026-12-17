// Which rules a feature cites for this case (#772). Many features know only the federal rules and Georgia's. For a
// case in another state they show the federal ones, which is often close but not the same, so they say so.
// Pure logic with no DOM code, shared by the browser (window.RuleSource), the agent tool registry and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.RuleSource = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const Jur = () => (isNode ? require("./jurisdictions") : self.Jurisdictions);

  /**
   * { id, name, law, borrowed }: law is the rules the feature will cite (one of `supported`, falling back to "US"),
   * borrowed is true when that isn't the case's own court system.
   */
  function forCase(caseData, supported = ["US", "GA"]) {
    let j = null;
    try { j = Jur() && Jur().forCase(caseData || {}); } catch { j = null; }
    const id = String((j && j.id) || "US").toUpperCase(), name = (j && j.name) || id;
    const law = supported.includes(id) ? id : "US";
    return { id, name, law, borrowed: law !== id };
  }

  /** The note to show when the rules are borrowed, or "" */
  function note(caseData, supported) {
    const r = forCase(caseData, supported);
    if (!r.borrowed) return "";
    return `This case is in a ${r.name} court, but the rules cited here are the federal rules. Many states follow them closely, but rule numbers, deadlines and details can differ, so check ${r.name}'s rules and change the citations in any draft before you file.`;
  }

  return { forCase, note };
});
