// Agent tool: whats_next. The Overview tab's Next steps panel (next-steps.js): what to do now and why, most pressing
// first, from the deadlines, discovery, the docket, follow-ups and the proof chart. Read-only.
(function () {
  AgentTools.register({
    name: "whats_next",
    description: "Lists what to do next in the case, most pressing first, each with why and the button that does it: deadlines, discovery " +
      "to answer or chase, new docket entries, follow-ups due and elements of the claims with no proof. The same list as Overview → Next steps.",
    parameters: { type: "object", properties: { all: { type: "boolean", description: "Every step, not just the first six." } } },
    edits: false,
    guide: "whats_next gives the case's next steps, most pressing first. Use it when the user asks what to do next or where things stand, and explain each step in plain words.",
    run: async args => {
      const stage = ProSeGuide.stage(caseData);
      const steps = ProSeGuide.nextSteps(caseData, { limit: args.all ? 0 : 6 });
      return {
        result: {
          stage: stage.label,
          steps: steps.map((s, i) => ({ rank: i + 1, step: s.title, why: s.detail, due: s.due || undefined, urgent: s.urgent || undefined, button: s.action ? s.action.label : undefined }))
        },
        step: { text: `Next steps: ${steps.length ? steps.slice(0, 3).map(s => s.title).join("; ") : "nothing pressing"}` }
      };
    }
  });
})();
