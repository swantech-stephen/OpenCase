// Agent tools for "After a discovery order" (#644): the same order tracking and drafts as Case → After a discovery order.
(function () {
  AgentTools.register({
    name: "draft_discovery_sanctions",
    description: "After the court orders them to answer discovery (granted motion to compel): record the order and its comply-by date, whether they complied, " +
      "and draft a motion for the expenses of the motion to compel or a motion for sanctions for not obeying the order, each with a proposed order. " +
      "Without arguments it lists the discovery orders and where each stands.",
    parameters: {
      type: "object",
      properties: {
        order: { type: "string", description: "The order's id from the list; leave out to add one with title and enteredOn." },
        title: { type: "string" }, enteredOn: { type: "string", description: "YYYY-MM-DD" }, complyBy: { type: "string", description: "YYYY-MM-DD" },
        complied: { type: "string", enum: ["", "yes", "partly", "no"] },
        sanctions: { type: "array", items: { type: "string", enum: Object.keys(DiscoverySanctions.SANCTIONS) } },
        draft: { type: "string", enum: ["expenses", "sanctions"] }
      }
    },
    edits: true,
    subagents: false,
    guide: "When the court ordered them to answer discovery and they didn't, or to ask for the expenses of a motion to compel, use draft_discovery_sanctions.",
    run: async (args, ctx) => {
      const view = () => DiscoverySanctions.list(caseData).map(o => ({ id: o.id, title: o.title, enteredOn: o.enteredOn, complyBy: o.complyBy, complied: o.complied || "not checked", status: DiscoverySanctions.status(o).text, sanctions: o.sanctions }));
      const changing = args.enteredOn || args.order && (args.complyBy || args.complied != null || args.sanctions || args.draft);
      if (!changing) return { result: { orders: view(), sanctionsMenu: Object.fromEntries(Object.entries(DiscoverySanctions.SANCTIONS).map(([k, s]) => [k, s.label])) }, step: { text: "Read the discovery orders" } };
      const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
      let o = args.order ? DiscoverySanctions.find(caseData, args.order) : null;
      if (args.order && !o) return ctx.fail(`No discovery order ${args.order}. Call draft_discovery_sanctions with no arguments for the list.`);
      if (!o) { o = DiscoverySanctions.add(caseData, { title: args.title, enteredOn: args.enteredOn, complyBy: args.complyBy }); if (o.error) return ctx.fail(o.error); }
      const f = {};
      ["complyBy", "complied", "sanctions"].forEach(k => { if (args[k] != null) f[k] = args[k]; });
      if (Object.keys(f).length) DiscoverySanctions.edit(caseData, o.id, f);
      saveCaseState();
      if (typeof renderDiscoverySanctions === "function") renderDiscoverySanctions();
      const drafted = args.draft ? draftDiscoverySanctions(o.id, args.draft) : [];
      return { result: { order: view().find(x => x.id === o.id), drafted, note: drafted.length ? "Drafts only; the user reviews and files them." : "" }, step: { text: drafted.length ? `Drafted ${drafted.join(" and ")}` : `Recorded ${o.title}` } };
    }
  });
})();
