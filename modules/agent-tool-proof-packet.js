// Agent tool for the proof packet, the same as Records → Proof packet (#1124)
(function () {
  AgentTools.register({
    name: "proof_packet",
    description: "Gather every record about one problem or dispute (a buyer, contractor, insurer, company or person) across money lines, journal, " +
      "Testify notes, contracts, equipment log, grain and livestock sales and pesticide records, in date order with money totals, for a claim, " +
      "complaint or lawyer. Finds by words and dates; can pick records and put the list in a draft.",
    parameters: { type: "object", properties: {
      query: { type: "string", description: "Words to look for; commas separate alternatives, like \"Valley Grain, scale ticket\"" },
      from: { type: "string", description: "Earliest date, YYYY-MM-DD" },
      to: { type: "string", description: "Latest date, YYYY-MM-DD" },
      title: { type: "string", description: "Title for the list" },
      pick: { type: "array", items: { type: "string" }, description: "Record keys to use (from an earlier result); empty uses every match" },
      draft: { type: "boolean", description: "Put the list in a draft" } } },
    edits: true,
    guide: "proof_packet finds every dated record about a problem by words and dates across the records areas and can draft the dated list; it lists records, it doesn't argue what they prove.",
    run: async (args, ctx) => {
      const changes = ["query", "from", "to", "title"].some(k => args[k] != null) || args.pick || args.draft;
      if (changes) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      const f = {};
      for (const k of ["query", "from", "to", "title"]) if (args[k] != null) f[k] = args[k];
      if (args.pick) f.picked = args.pick;
      else if (args.query != null) f.picked = [];
      const r = ProofPacket.save(caseData, f);
      if (r.error) return ctx.fail(r.error);
      if (changes) saveCaseState();
      const b = ProofPacket.build(caseData);
      let drafted = null;
      if (args.draft) { const d = draftProofPacket(""); if (d.error) return ctx.fail(d.error); drafted = d.title; }
      return { result: { title: b.title, count: b.rows.length, moneyIn: b.moneyIn, moneyOut: b.moneyOut, rows: b.rows.slice(0, 60).map(({ key, kind, date, title, amount }) => ({ key, kind, date, title, amount })), drafted },
        step: drafted ? `Drafted "${drafted}" with ${b.rows.length} records` : `Proof packet: ${ProofPacket.summaryText(b)}` };
    }
  });
})();
