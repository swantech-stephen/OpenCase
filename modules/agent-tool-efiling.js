// Agent tool: get_filings (issue #282). What E-file knows: the filings recorded from file-stamped copies, which
// documents are filed and which aren't, and the court's e-filing sites. Filing itself is done by the user on the
// court's site; the agent can point them to E-file in the document editor.
(function () {
  AgentTools.register({
    name: "get_filings",
    description: "List what has been filed (from the file-stamped copies attached in E-file: date, case number, envelope), " +
      "which drafts are filed and which are not, and the court's e-filing sites. Read-only.",
    parameters: { type: "object", properties: {} },
    edits: false,
    guide: "To say what has been filed and where to e-file, get_filings. The user files on the court's site through E-file in the document editor; you can't file for them.",
    run: async () => {
      const filings = Efiling.filingsOf(caseData).map(f => ({ title: f.title, filedAt: f.filedAt, caseNumber: f.caseNumber, envelope: f.envelope }));
      const drafts = (caseData.drafts || []).map(d => ({ title: d.title, filed: d.filed ? d.filed.at || true : false }));
      const portals = Efiling.portalsFor(caseData).map(p => ({ name: p.name, url: p.url }));
      return { result: { filings, drafts, portals }, step: { text: `${filings.length} filing${filings.length === 1 ? "" : "s"} recorded` } };
    }
  });
})();
