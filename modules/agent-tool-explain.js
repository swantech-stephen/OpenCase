// Agent tools: explain_legal_text and add_court_deadline. What the Explain button on selected text does
// (open-explain.js): a plain-language explanation and the deadline the text sets, counted by OpenCase; and putting
// that deadline on the court calendar.
(function () {
  AgentTools.register({
    name: "explain_legal_text",
    description: "Explains legal text (an order, a rule, a motion, a letter) in plain words: what it says, what it means for the user's side, " +
      "what they must do, its legal terms, and the deadline it sets. The deadline's date is counted by OpenCase from the text's rule " +
      "(pass start_date when the text counts from an event whose date it doesn't state). Doesn't change the case.",
    parameters: {
      type: "object",
      required: ["text"],
      properties: {
        text: { type: "string", description: "The text to explain, copied exactly." },
        source: { type: "string", description: "Where it comes from, e.g. 'Order of March 2, Exhibit 4 Pg 1'." },
        start_date: { type: "string", description: "YYYY-MM-DD the deadline is counted from, when the text doesn't state it (e.g. the date the motion was served)." }
      }
    },
    edits: false,
    guide: "explain_legal_text explains legal text in plain words with its deadline. Give the user the deadline's date only as the tool counts it, and offer to add it with add_court_deadline.",
    run: async (args, ctx) => {
      const text = String(args.text || "").trim();
      if (!text) return ctx.fail("Give the text to explain.");
      const out = await fetchExplanation(text, { source: args.source || "", outside: ctx.inPool });
      const deadline = args.start_date ? ExplainText.countDeadline(out.deadline, args.start_date) : out.deadline;
      return {
        result: { ...out, deadline, disclaimer: ExplainText.DISCLAIMER },
        step: { text: `Explained ${args.source ? args.source : "the text"}${deadline && deadline.date ? `; deadline ${deadline.date}` : ""}` }
      };
    }
  });

  AgentTools.register({
    name: "add_court_deadline",
    description: "Puts a deadline on the court calendar, with the words that set it. Use the date explain_legal_text counted; don't work out dates yourself.",
    parameters: {
      type: "object",
      required: ["what", "date"],
      properties: {
        what: { type: "string", description: "What must be done, e.g. 'File a response to the motion to compel'." },
        date: { type: "string", description: "YYYY-MM-DD." },
        quote: { type: "string", description: "The words that set the deadline." },
        source: { type: "string", description: "The document it comes from." }
      }
    },
    edits: true,
    guide: "add_court_deadline puts a deadline on the court calendar; only with a date explain_legal_text counted or the user gave.",
    run: async (args, ctx) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(args.date || ""))) return ctx.fail("date must be YYYY-MM-DD.");
      const claim = ctx.claimEdit();
      if (claim && claim.error) return ctx.fail(claim.error);
      const added = addExplainedDeadline({ kind: "date", what: String(args.what || "Deadline"), date: args.date, quote: String(args.quote || "") }, { source: args.source || "" });
      return {
        result: { added, note: added ? "On the court calendar." : "Already on the calendar." },
        step: { text: added ? `Added to the calendar: ${args.what} (${args.date})` : `Already on the calendar: ${args.what}` }
      };
    }
  });
})();
