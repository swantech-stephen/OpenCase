// Agent tools for protective orders (#502), the same as the Protective order window.
(function () {
  AgentTools.register({
    name: "protective_order_status",
    rules: ["US", "GA"],
    description: "Reads the protective order (confidentiality order): whether one is proposed or entered, its terms, the documents designated confidential by either side, drafts that cite a designated document and may need filing under seal, and what is unusual in the other side's proposed order.",
    parameters: { type: "object", properties: {} },
    edits: false,
    guide: "protective_order_status shows the confidentiality order, designated documents and filing-under-seal warnings.",
    run: async () => {
      const P = ProtectiveOrder;
      const p = P.state(caseData);
      return { result: { status: p.status, enteredOn: p.enteredOn || null, terms: p.terms,
        designated: P.designated(caseData).map(x => ({ exhibit: x.id, by: x.by, level: P.LEVELS[x.level] })),
        sealWarnings: P.sealWarnings(caseData).map(s => ({ draft: s.title, exhibits: s.exhibits })),
        theirOrderFlags: p.theirText ? P.compare(p.theirText, { selfRepresented: protectiveOrderSelfRepresented() }).map(f => f.text) : null } };
    }
  });
  AgentTools.register({
    name: "draft_protective_order",
    rules: ["US", "GA"],
    description: "Drafts a stipulated protective order (confidentiality order) from plain terms: what can be marked confidential, who may see it, an attorneys' eyes only tier, days to confer on a challenge, days to return or destroy at the end, claw-back. It is a draft for the parties to agree on; nothing is filed.",
    parameters: { type: "object", properties: {
      categories: { type: "array", items: { type: "string", enum: Object.keys(ProtectiveOrder.CATEGORIES) } },
      other: { type: "string", description: "Other kinds of material that can be designated" },
      who: { type: "array", items: { type: "string", enum: Object.keys(ProtectiveOrder.WHO) } },
      aeo: { type: "boolean" }, clawback: { type: "boolean" },
      challengeDays: { type: "integer" }, endDays: { type: "integer" } } },
    edits: true,
    subagents: false,
    guide: "draft_protective_order drafts a stipulated confidentiality order for the person to review.",
    run: async (args, ctx) => {
      { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      const d = draftProtectiveOrder(Object.keys(args || {}).length ? args : null);
      return { result: { ok: true, draft: d.title }, step: { text: `Drafted ${d.title}` } };
    }
  });
  AgentTools.register({
    name: "mark_their_designation",
    rules: ["US", "GA"],
    description: "Records that the other side designated one of their produced documents confidential or attorneys' eyes only (level confidential, aeo, or empty to clear), so drafts that cite it get a filing-under-seal warning. Can also save the text of their proposed protective order to check it.",
    parameters: { type: "object", properties: {
      exhibit: { type: "string", description: "Exhibit id, e.g. Exhibit 4" },
      level: { type: "string", enum: ["confidential", "aeo", ""] },
      theirOrderText: { type: "string", description: "The text of the protective order they proposed, to check" } } },
    edits: true,
    guide: "mark_their_designation records the other side's confidentiality designations or saves their proposed order to check.",
    run: async (args, ctx) => {
      { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      const out = {};
      if (args.theirOrderText) {
        saveProtectiveOrder({ theirText: args.theirOrderText });
        out.flags = ProtectiveOrder.compare(args.theirOrderText, { selfRepresented: protectiveOrderSelfRepresented() }).map(f => f.text);
      }
      if (args.exhibit) {
        const r = markTheirDesignation(args.exhibit, args.level || "");
        if (r.error) return ctx.fail(r.error);
        out.marked = r;
      }
      return { result: { ok: true, ...out }, step: { text: args.exhibit ? `Marked ${args.exhibit} as designated by the other side` : "Checked their proposed protective order" } };
    }
  });
})();
