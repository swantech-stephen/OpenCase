// Agent tool: what's waiting on the person (#1242), the same list as the Waiting on you window.
AgentTools.register({
  name: "waiting_on_you",
  description: "What needs the person now: deadlines soon or passed, new docket entries, questions the AI asked them, what their phone sent, readings to check, papers that look missing. Use for 'what do I need to do', 'what's waiting on me', 'what needs my attention today'.",
  parameters: { type: "object", properties: { days: { type: "integer", description: "How many days ahead to count deadlines (default 7)" } } },
  edits: false,
  guide: "waiting_on_you: everything that needs the person, most pressing first; walk them through it one item at a time.",
  run: async (args, ctx) => {
    const days = Math.min(60, Math.max(1, Number(args && args.days) || 7));
    const s = WaitingOnYou.summary(ctx.caseData, { days });
    return { result: { total: s.total, urgent: s.urgent, text: WaitingOnYou.text(ctx.caseData, { days }) }, step: { text: s.total ? `${s.total} things waiting on you` : "Nothing waiting on you" } };
  }
});
