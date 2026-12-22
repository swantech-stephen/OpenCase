// Agent tool: sales_log (#1320). The same log the Sales log window keeps: what sold at the counter, day by day.
AgentTools.register({
  name: "sales_log",
  description: "The sales log: what was sold at the stand, counter or shop, day by day (item, how many, price, cash or card). Reads totals for today, this month, each day and each item, and adds a sale. A record of sales only; it works out no tax.",
  parameters: {
    type: "object",
    properties: {
      add: { type: "object", description: "A sale to add", properties: {
        item: { type: "string", description: "What was sold, e.g. \"Eggs\"" },
        qty: { type: "number", description: "How many (default 1)" },
        price: { type: "string", description: "Dollars for one, e.g. \"5.00\". Leave out to use the price on the channel board's price list" },
        on: { type: "string", description: "The day, YYYY-MM-DD (leave out for today)" },
        paid: { type: "string", enum: Object.keys(Sales.PAID) },
        note: { type: "string" }
      }, required: ["item"] },
      remove: { type: "string", description: "The id of a sale to remove, e.g. SL12" },
      from: { type: "string", description: "Read only sales on or after this day, YYYY-MM-DD" },
      to: { type: "string", description: "Read only sales on or before this day, YYYY-MM-DD" }
    }
  },
  edits: true,
  subagents: true,
  guide: "sales_log reads what sold (today, this month, by day, by item); add: {item, qty, price, on, paid} records a sale; remove: id.",
  run: async (args = {}, ctx) => {
    if (args.add || args.remove) {
      const blocked = ctx.claimEdit();
      if (blocked) return ctx.fail(blocked);
    }
    if (args.add) {
      const a = args.add;
      const listed = ChannelBoard.read(caseData).prices.find(p => p.item.toLowerCase() === String(a.item || "").trim().toLowerCase());
      if ((a.price == null || a.price === "") && !listed) return ctx.fail(`Give the price for one: "${a.item}" isn't on the price list.`);
      const r = Sales.add(caseData, { ...a, item: listed ? listed.item : a.item, price: a.price == null || a.price === "" ? (listed.price / 100).toFixed(2) : a.price, unit: listed ? listed.unit : "", by: "agent" });
      if (r.error) return ctx.fail(r.error);
      saveCaseState();
      return { result: { added: r.entry }, step: `Sales log: ${r.entry.qty} × ${r.entry.item}, ${Sales.money(Math.round(r.entry.qty * r.entry.cents))} on ${r.entry.on}` };
    }
    if (args.remove) {
      const r = Sales.remove(caseData, String(args.remove));
      if (r.error) return ctx.fail(r.error);
      saveCaseState();
      return { result: { removed: args.remove }, step: "Removed a sale from the sales log" };
    }
    if (args.from || args.to) {
      const o = { from: String(args.from || ""), to: String(args.to || "") };
      const t = Sales.totals(caseData, o);
      return { result: { ...o, sales: t.sales, total: Sales.money(t.total), cash: Sales.money(t.cash), card: Sales.money(t.card), days: Sales.byDay(caseData, o).slice(0, 62).map(d => ({ on: d.on, sales: d.sales, total: Sales.money(d.total) })), items: Sales.byItem(caseData, o).slice(0, 30).map(i => ({ item: i.item, qty: i.qty, total: Sales.money(i.total) })) }, step: "Read the sales log" };
    }
    return { result: Sales.forAgent(caseData), step: "Read the sales log" };
  }
});
