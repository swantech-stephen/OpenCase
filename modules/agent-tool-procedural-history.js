// Agent tool: procedural_history (issue #458). The same text as the Procedural history panel's Copy button.
AgentTools.register({
  name: "procedural_history",
  description: "Write the case's procedural history (what was filed, served, heard and ordered, in date order) from the docket, filings, court papers and service log, each step with its citation. Steps with no filing behind them are marked for the person to fill in.",
  parameters: { type: "object", properties: {
    cited_only: { type: "boolean", description: "Leave out steps that have no filing behind them" }
  } },
  edits: false,
  guide: "procedural_history: the case's procedural history with citations, for a brief's background section. Never add steps it doesn't list.",
  run: async (args) => {
    const steps = ProceduralHistory.steps(caseData, proceduralHistoryOpts());
    const text = ProceduralHistory.text(caseData, proceduralHistoryOpts({ includeMissing: !args.cited_only }));
    const missing = steps.filter(s => s.missing).length;
    return {
      result: text ? `${text}${missing && !args.cited_only ? `\n\n(${missing} step${missing === 1 ? "" : "s"} marked: nothing filed behind ${missing === 1 ? "it" : "them"} yet.)` : ""}` : "No procedural history yet: the case has no docket entries, recorded filings, court dates or service records.",
      step: `Procedural history: ${steps.length} step${steps.length === 1 ? "" : "s"}`
    };
  }
});
