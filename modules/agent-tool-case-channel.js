// Agent tool: case_channel, #1250. Lists today's channel lineup, or opens the channel window.
AgentTools.register({
  name: "case_channel",
  description: "The case channel: a TV-style channel for a spare screen that plays this case's own records (coming up, the story, an exhibit spotlight, numbers, what's still open). Lists today's lineup, or opens the channel window.",
  parameters: { type: "object", properties: { open: { type: "boolean", description: "Open the channel window too" } } },
  edits: false,
  subagents: false,
  guide: "case_channel lists today's lineup of the case channel, a TV-style screen of the case's own records; open: true opens its window.",
  run: async (args) => {
    const prog = await caseChannelProgram();
    if (args && args.open) { openCaseChannelWindow(); if (window.caseChannelBus) caseChannelSend(); else openCaseChannel(); }
    const result = { title: prog.title, seed: prog.seed, segments: prog.segments.map(s => ({ id: s.id, title: s.title, cards: s.cards.length, first: s.cards[0] && s.cards[0].heading })) };
    return { result, step: `Case channel: ${prog.segments.length} segment${prog.segments.length === 1 ? "" : "s"} today` };
  }
});
