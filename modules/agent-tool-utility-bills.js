// Agent tool for utility bills (#1214), the same as Utility bills in the menu
(function () {
  AgentTools.register({
    name: "utility_bills",
    description: "Read power, gas, water, phone or internet bills (account, service period, meter readings actual or estimated, usage, charges, past due, due date, disconnection date), show usage by month and what stands out (a usage jump, estimated readings in a row, a new charge), put a disconnection date on the calendar, and hand a bill to Utility shutoff or the phone/internet bill dispute.",
    parameters: { type: "object", properties: {
      read: { type: "array", items: { type: "string" }, description: "Exhibit ids of bills to read" },
      use: { type: "object", description: "{ bill: UB1, where: shutoff|telecom }: give a bill to Utility shutoff or the phone, internet or cable bill dispute" } } },
    edits: true,
    guide: "utility_bills reads utility, phone and internet bills by month, flags jumps and estimated readings, and puts a disconnection date on the calendar.",
    run: async (args, ctx) => {
      const U = UtilityBills, steps = [];
      if ((args.read && args.read.length) || args.use) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      for (const id of args.read || []) {
        const ex = (CaseDocs.exhibits(caseData) || []).find(x => x.id === id);
        if (!ex) return ctx.fail(`No exhibit ${id}.`);
        const r = await readUtilityBill(ex, { outside: ctx.inPool });
        if (r.error) return ctx.fail(r.error);
        steps.push(`Read ${id}`);
      }
      if (args.use) { const r = useUtilityBill(args.use.bill, args.use.where); if (r.error) return ctx.fail(r.error); steps.push(r.done); }
      const accounts = U.accounts(U.list(caseData)).map(bs => { const f = bs[bs.length - 1].fields, a = U.analyze(bs);
        return { provider: f.provider || "", service: f.service || "", account: f.account || "", bills: bs.map(b => ({ id: b.id, cite: b.cite, ...Object.fromEntries(Object.entries(b.fields).map(([k, v]) => [k, U.show(k, v, b.fields)])) })), points: a.points.map(p => p.what) }; });
      return { result: { accounts, note: "Points are things to ask the provider about, not findings." }, step: { text: steps.join("; ") || "Listed the utility bills" } };
    }
  });
})();
