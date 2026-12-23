// What kind of matter a case is: a lawsuit (the default), or records kept for a business, a farm or yourself.
// A matter that isn't a lawsuit hides the court tools (discovery, motions, trial) so the screen shows what that
// matter uses: documents, the chronology, people, deadlines, notes and money. Pure: shared with Node tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.MatterType = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const TYPES = [
    { id: "lawsuit", label: "A lawsuit or court case", short: "Lawsuit",
      detail: "Pleadings, discovery, motions, deadlines from court rules and trial.", court: true },
    { id: "business", label: "Business records", short: "Business",
      detail: "Contracts, invoices, disputes with customers or vendors, permits and renewals.", court: false },
    { id: "farm", label: "Farm records", short: "Farm",
      detail: "Grants, loans, leases, equipment, inspections, crop and livestock records.", court: false },
    { id: "personal", label: "Personal records", short: "Personal",
      detail: "Household papers, policies and bills, or a problem you're documenting: a landlord, an insurer, an employer, a purchase.", court: false }
  ];
  const IDS = TYPES.map(t => t.id);

  // Workspace tabs a non-court matter doesn't use
  const COURT_TABS = ["claims", "discovery", "court"];

  function find(id) { return TYPES.find(t => t.id === id) || null; }

  /** The matter's type id; a case without one is a lawsuit (every case made before this existed). */
  function of(caseData) {
    const id = caseData && caseData.matterType;
    return IDS.includes(id) ? id : "lawsuit";
  }

  function isCourt(caseData) { return find(of(caseData)).court; }

  /** Sets the type; returns true when it changed. Unknown ids are refused. */
  function set(caseData, id) {
    if (!caseData || !IDS.includes(id)) return false;
    if (of(caseData) === id && (caseData.matterType || id === "lawsuit")) return false;
    if (id === "lawsuit") delete caseData.matterType;
    else caseData.matterType = id;
    return true;
  }

  /** The name a matter with no parties goes by ("MacDonald Family Farm"); "" when it has none */
  function nameOf(caseData) {
    const info = caseData && caseData.caseInfo;
    return String((info && info.matterName) || "").trim().slice(0, 120);
  }
  /** Names the matter; a blank name takes it away. Returns true when it changed. */
  function setName(caseData, name) {
    const next = String(name == null ? "" : name).replace(/\s+/g, " ").trim().slice(0, 120);
    if (next === nameOf(caseData)) return false;
    if (!caseData.caseInfo || typeof caseData.caseInfo !== "object") caseData.caseInfo = {};
    if (next) caseData.caseInfo.matterName = next; else delete caseData.caseInfo.matterName;
    return true;
  }

  function tabAllowed(caseData, tabId) { return isCourt(caseData) || !COURT_TABS.includes(tabId); }

  /** One line for the agent's case details, so it doesn't steer a records matter toward court filings. */
  function contextLine(caseData) {
    const t = find(of(caseData));
    if (t.court) return "Matter type: Lawsuit";
    return `Matter type: ${t.short} records${nameOf(caseData) ? ` for ${nameOf(caseData)}` : ""} (not a lawsuit). Help keep, organize and find records, dates and money; ` +
      "don't suggest court filings unless the user asks about going to court. " +
      "The user's screen calls each document \"Document N\" where this matter stores \"Exhibit N\": when they say Document 3 they mean Exhibit 3. " +
      "Keep \"Exhibit N\" in tool calls and in #[Exhibit N, Pg N] tags; the screen shows them the right way.";
  }

  /** The heading the matter shows when no parties are entered. */
  function emptyTitle(caseData) {
    const t = find(of(caseData));
    if (nameOf(caseData)) return nameOf(caseData);
    return t.court ? "New case" : `${t.short} records`;
  }

  /**
   * How a document's label reads on the screen (#1379): a records matter has documents, not exhibits, so
   * "Exhibit 3, Pg 2" shows as "Document 3, Pg 2". Nothing stored changes; a lawsuit shows the label as it is.
   */
  function docLabel(caseData, label) {
    const text = label == null ? "" : String(label);
    return isCourt(caseData) ? text : text.replace(/\bExhibit(?= (?:\d+|[A-Z]{1,2})\b)/g, "Document");
  }
  /** The name of the plain category's tag: Evidence in a lawsuit, Paper elsewhere */
  function categoryWord(caseData, word) { return !isCourt(caseData) && word === "Evidence" ? "Paper" : word; }

  return { TYPES, IDS, COURT_TABS, find, of, isCourt, set, tabAllowed, contextLine, emptyTitle, nameOf, setName, docLabel, categoryWord };
});
