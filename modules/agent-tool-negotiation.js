// Agent tool: negotiation practice (issue #362). The chat agent can open the practice window, or read past talks
// and their reviews. The talk itself is the person's: the agent doesn't negotiate for them.
AgentTools.register({
  name: "practice_negotiation",
  description: "Settlement negotiation practice, where the AI plays the other side. action 'open' opens the practice window for the person (opening number, private walk-away point, what they know of the other side); 'list' lists past practice talks with their offers and outcome; 'read' gives one talk's transcript and review (id from 'list'). Practice only: never tell the person what to accept.",
  parameters: { type: "object", properties: { action: { type: "string", enum: ["open", "list", "read"] }, id: { type: "string" } }, required: ["action"] },
  edits: false,
  subagents: false,
  guide: "To help someone rehearse a settlement talk, practice_negotiation with action 'open'; 'list' and 'read' show past talks and their reviews.",
  run: async (args, ctx) => {
    if (args.action === "open") {
      openNegotiation();
      return { result: "Opened the practice window. The person sets their numbers and talks; the walk-away point stays private from the AI's side.", step: "Opened negotiation practice" };
    }
    const list = Negotiation.sessions(ctx.caseData);
    if (args.action === "list") {
      return { result: list.length ? list.map(s => { const st = Negotiation.stats(s); return { id: s.id, at: s.at, turns: s.turns.length, your_last_offer: st.yourLast ? Damages.money(st.yourLast) : null, their_last_offer: st.theirLast ? Damages.money(st.theirLast) : null, outcome: s.outcome || "in progress", reviewed: !!s.review }; }) : "No practice talks yet.", step: "Listed practice talks" };
    }
    const s = Negotiation.find(ctx.caseData, args.id) || list[list.length - 1];
    if (!s) return ctx.fail("No practice talk to read.");
    return { result: { transcript: Negotiation.transcript(s, { themName: "Other side" }), outcome: s.outcome || "in progress", review: s.review }, step: "Read a practice talk" };
  }
});
