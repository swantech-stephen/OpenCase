// Agent tool: suggest_board_connections. The agent's way to press ⇄ Suggest connections on a case board card
// (case-board-suggest-view.js): links the card's #[…] tags, then asks about every other card, in the shared
// subagent pool. The AI's links come in as dashed suggestions the user accepts or rejects.
(function () {
  function findCard(ref) {
    const want = String(ref || "").trim().toLowerCase();
    if (!want) return null;
    const cards = CaseBoard.boardOf(caseData).cards;
    return cards.find(c => String(c.id).toLowerCase() === want)
      || cards.find(c => BoardSuggest.refOf(caseData, c).toLowerCase() === want)
      || null;
  }

  AgentTools.register({
    name: "suggest_board_connections",
    description: "Press Suggest connections (⇄) on one case board card: links its #[…] tags, then asks the AI about every other unconnected card, " +
      "one subagent per batch. New links are dashed suggestions the user reviews (review_board_suggestions accepts them when the user says so). " +
      "Name the card as get_case_board shows it, e.g. 'Fact 3', 'Exhibit 2' or 'Count 1 · Element 2'.",
    parameters: {
      type: "object",
      properties: { card: { type: "string", description: "The card, as get_case_board names it, or its id." } },
      required: ["card"]
    },
    guide: "To find every connection for one card on the case board systematically, suggest_board_connections on it (the card must be on the board: add_to_board first).",
    run: async (args, ctx) => {
      const card = findCard(args.card);
      if (!card) return ctx.fail(`No card "${args.card}" on the case board. Call get_case_board for the names, or add_to_board first.`);
      const blocked = ctx.claimEdit();
      if (blocked) return ctx.fail(blocked);
      const out = await caseBoardSuggestConnections(card.id, { outside: ctx.inPool });
      if (!out) return ctx.fail("Suggest connections is already running on that card.");
      const name = BoardSuggest.refOf(caseData, card) || args.card;
      const text = `Suggested connections for ${name}: ${out.tagLinks} from #tags, ${out.suggested} suggested${out.unanswered.length ? `, ${out.unanswered.length} unanswered` : ""}${out.stopped ? " (stopped)" : ""}`;
      logAI("Agent: Board", text);
      return { result: { ok: !out.error, card: name, ...out }, step: { text } };
    }
  });
})();
