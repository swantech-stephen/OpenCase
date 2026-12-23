// Agent tool: next steps as buttons under the reply, so the agent can say less and the person can click instead of
// reading a list. A button sends its prompt as the next message, the same as typing it.
(function () {
  AgentTools.register({
    name: "suggest_next",
    description: "Offer the user up to four next steps as buttons under your reply, instead of listing options in the text. Each has a short label and the message it sends when clicked. Call it once, last, right before your final reply.",
    parameters: { type: "object", properties: {
      options: { type: "array", description: "Up to four next steps, the most useful first", items: { type: "object", properties: {
        label: { type: "string", description: "What the button says, a few words, starting with a verb: \"Draft the response\"" },
        prompt: { type: "string", description: "The full message to send when it is clicked, written so it stands alone" } },
        required: ["label", "prompt"] } } },
      required: ["options"] },
    edits: false,
    subagents: false,
    guide: "suggest_next puts next steps under your reply as buttons; use it instead of writing a list of options.",
    run: async (args, ctx) => {
      const options = ChatAgent.cleanSuggestions(args && args.options);
      if (!options.length) return ctx.fail("Give one to four options, each with a label and a prompt.");
      if (ctx && ctx.run) ctx.run.suggestions = options;
      return { result: { shown: options.map(o => o.label), note: "The buttons go under your reply. Don't repeat them in the text: finish in a sentence or two." } };
    }
  });
})();
