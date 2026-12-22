// Agent tool: story_to_facts (issue #352). Splits a story the person told (spoken or typed) into dated facts, the
// same function as Case → Tell your story. They stay suggestions unless the person said to add them (accept: true).
AgentTools.register({
  name: "story_to_facts",
  description: "Splits the person's own account of what happened into separate dated chronology facts, in their words. Returns the facts as suggestions; with accept: true (only when the person asked to add them) they're added to the chronology. Use Case → Tell your story for the person to speak it.",
  parameters: {
    type: "object",
    properties: {
      story: { type: "string", description: "The person's account, as they told it" },
      accept: { type: "boolean", description: "Add the facts to the chronology now" }
    },
    required: ["story"]
  },
  edits: true,
  reads: false,   // it keeps what it finds with the case as suggestions, so it is Agent-only (#1336)
  subagents: true,
  guide: "story_to_facts turns the person's spoken or typed story into dated chronology facts (suggestions unless accept: true).",
  run: async (args, ctx) => {
    let facts;
    try { facts = await splitStoryIntoFacts(args.story, { outside: ctx.inPool }); } catch (err) { return ctx.fail(err.message); }
    if (args.accept && facts.length) { { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); } addStoryFacts(facts); }
    return { result: { facts, added: !!(args.accept && facts.length) }, step: `${args.accept ? "Added" : "Found"} ${facts.length} fact${facts.length === 1 ? "" : "s"} in the story` };
  }
});
