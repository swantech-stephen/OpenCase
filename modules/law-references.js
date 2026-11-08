// Local copy of common laws, statutes, and procedural rules for case citations
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.LawReferences = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const DEFAULT_STATUTES = [
    // Federal Rules of Civil Procedure (FRCP)
    { id: "FRCP-8", citation: "Fed. R. Civ. P. 8", title: "General Rules of Pleading (Claim for Relief)", jurisdiction: "Federal", tag: "FRCP Rule 8" },
    { id: "FRCP-9", citation: "Fed. R. Civ. P. 9", title: "Pleading Special Matters (Fraud, Mistake)", jurisdiction: "Federal", tag: "FRCP Rule 9" },
    { id: "FRCP-11", citation: "Fed. R. Civ. P. 11", title: "Signing Pleadings, Representations, Sanctions", jurisdiction: "Federal", tag: "FRCP Rule 11" },
    { id: "FRCP-12b6", citation: "Fed. R. Civ. P. 12(b)(6)", title: "Failure to State a Claim upon Which Relief Can Be Granted", jurisdiction: "Federal", tag: "FRCP Rule 12(b)(6)" },
    { id: "FRCP-15", citation: "Fed. R. Civ. P. 15", title: "Amended and Supplemental Pleadings", jurisdiction: "Federal", tag: "FRCP Rule 15" },
    { id: "FRCP-26", citation: "Fed. R. Civ. P. 26", title: "Duty to Disclose; General Provisions Governing Discovery", jurisdiction: "Federal", tag: "FRCP Rule 26" },
    { id: "FRCP-30", citation: "Fed. R. Civ. P. 30", title: "Depositions by Oral Examination", jurisdiction: "Federal", tag: "FRCP Rule 30" },
    { id: "FRCP-33", citation: "Fed. R. Civ. P. 33", title: "Interrogatories to Parties", jurisdiction: "Federal", tag: "FRCP Rule 33" },
    { id: "FRCP-34", citation: "Fed. R. Civ. P. 34", title: "Producing Documents, Electronically Stored Information, and Tangible Things", jurisdiction: "Federal", tag: "FRCP Rule 34" },
    { id: "FRCP-36", citation: "Fed. R. Civ. P. 36", title: "Requests for Admission", jurisdiction: "Federal", tag: "FRCP Rule 36" },
    { id: "FRCP-37", citation: "Fed. R. Civ. P. 37", title: "Failure to Make Disclosures or Cooperate in Discovery; Sanctions", jurisdiction: "Federal", tag: "FRCP Rule 37" },
    { id: "FRCP-56", citation: "Fed. R. Civ. P. 56", title: "Summary Judgment", jurisdiction: "Federal", tag: "FRCP Rule 56" },

    // Georgia Civil Practice Act (O.C.G.A.)
    { id: "OCGA-9-11-8", citation: "O.C.G.A. § 9-11-8", title: "General Rules of Pleading", jurisdiction: "Georgia", tag: "O.C.G.A. § 9-11-8" },
    { id: "OCGA-9-11-12", citation: "O.C.G.A. § 9-11-12", title: "Defenses and Objections; When and How Presented", jurisdiction: "Georgia", tag: "O.C.G.A. § 9-11-12" },
    { id: "OCGA-9-11-26", citation: "O.C.G.A. § 9-11-26", title: "General Provisions Governing Discovery; Scope", jurisdiction: "Georgia", tag: "O.C.G.A. § 9-11-26" },
    { id: "OCGA-9-11-33", citation: "O.C.G.A. § 9-11-33", title: "Interrogatories to Parties", jurisdiction: "Georgia", tag: "O.C.G.A. § 9-11-33" },
    { id: "OCGA-9-11-34", citation: "O.C.G.A. § 9-11-34", title: "Production of Documents and Things", jurisdiction: "Georgia", tag: "O.C.G.A. § 9-11-34" },
    { id: "OCGA-9-11-36", citation: "O.C.G.A. § 9-11-36", title: "Requests for Admission", jurisdiction: "Georgia", tag: "O.C.G.A. § 9-11-36" },
    { id: "OCGA-9-11-56", citation: "O.C.G.A. § 9-11-56", title: "Summary Judgment", jurisdiction: "Georgia", tag: "O.C.G.A. § 9-11-56" },
    { id: "OCGA-13-6-1", citation: "O.C.G.A. § 13-6-1", title: "Damages for Breach of Contract - In General", jurisdiction: "Georgia", tag: "O.C.G.A. § 13-6-1" },
    { id: "OCGA-51-1-1", citation: "O.C.G.A. § 51-1-1", title: "Tort Defined", jurisdiction: "Georgia", tag: "O.C.G.A. § 51-1-1" }
  ];

  function listStatutes(caseData) {
    const custom = (caseData && Array.isArray(caseData.statutes)) ? caseData.statutes : [];
    return [...DEFAULT_STATUTES, ...custom];
  }

  function findStatute(query, caseData) {
    if (!query) return listStatutes(caseData);
    const q = String(query).toLowerCase().trim();
    return listStatutes(caseData).filter(s =>
      s.tag.toLowerCase().includes(q) ||
      s.citation.toLowerCase().includes(q) ||
      s.title.toLowerCase().includes(q)
    );
  }

  function addCustomStatute(caseData, statute) {
    if (!caseData) return null;
    if (!Array.isArray(caseData.statutes)) caseData.statutes = [];
    const entry = {
      id: statute.id || `custom-${Date.now()}`,
      citation: String(statute.citation || "").trim(),
      title: String(statute.title || "").trim(),
      jurisdiction: String(statute.jurisdiction || "Custom").trim(),
      tag: String(statute.tag || statute.citation || "").trim()
    };
    if (!entry.citation) return null;
    caseData.statutes.push(entry);
    return entry;
  }

  return {
    DEFAULT_STATUTES,
    listStatutes,
    findStatute,
    addCustomStatute
  };
});
