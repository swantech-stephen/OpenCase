// Agent tools for transcript orders (#505), the same as the Transcripts window.
(function () {
  AgentTools.register({
    name: "list_transcript_orders",
    rules: ["US", "GA"],
    description: "Reads the hearing and deposition transcript orders (court reporter, delivery, cost, when expected, whether received), past hearings with no transcript ordered, and for an appeal the deadline to order transcripts and which hearings the record needs.",
    parameters: { type: "object", properties: {} },
    edits: false,
    guide: "list_transcript_orders shows transcript orders, hearings with no transcript, and what an appeal needs.",
    run: async () => {
      const today = DiscoveryResponse.todayIso();
      const M = TranscriptOrders;
      const appeal = M.appealNeeds(caseData, lawGaUs(), today);
      return { result: {
        orders: M.list(caseData).map(o => ({ id: o.id, kind: o.kind, what: o.what, date: o.date, reporter: o.reporter, status: M.status(o, today).text,
          estimate: o.pages ? M.money(M.estimate(o)) : "", cost: o.cost ? M.money(o.cost) : "", filedAs: o.exhibit ? journalExhibitLabel(o.exhibit) : "" })),
        suggestions: M.suggestions(caseData, today),
        appeal: appeal.noticeOn ? { orderBy: appeal.due, rule: appeal.rule.cite, hearings: appeal.hearings.map(h => ({ date: h.date, what: h.what, order: h.order ? h.order.id : null })) } : null
      } };
    }
  });
  AgentTools.register({
    name: "add_transcript_order",
    rules: ["US", "GA"],
    description: "Adds or updates an order for a hearing or deposition transcript from the court reporter (delivery speed, estimated pages, rate in cents a page, ordered or received dates), like New transcript order in the Transcripts window. Nothing is sent. Give id to change one.",
    parameters: { type: "object", properties: {
      id: { type: "string" }, kind: { type: "string", enum: ["hearing", "deposition"] }, what: { type: "string" }, witness: { type: "string" },
      date: { type: "string", description: "YYYY-MM-DD of the hearing or deposition" }, reporter: { type: "string" }, contact: { type: "string" },
      speed: { type: "string", enum: Object.keys(TranscriptOrders.SPEEDS) }, pages: { type: "integer" }, rate: { type: "integer", description: "cents a page" },
      orderedOn: { type: "string" }, receivedOn: { type: "string" }, notes: { type: "string" } } },
    edits: true,
    guide: "add_transcript_order records a transcript order for the person to send to the court reporter.",
    run: async (args, ctx) => {
      { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      const { id, ...fields } = args;
      const out = saveTranscriptOrder(fields, id || null);
      if (out.error) return ctx.fail(out.error);
      return { result: { ok: true, id: out.order.id, expected: TranscriptOrders.expected(out.order) }, step: { text: `Transcript order ${out.order.id}: ${out.order.what}` } };
    }
  });
})();
