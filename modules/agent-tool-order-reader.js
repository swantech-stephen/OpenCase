// Agent tool for court orders (#1235), the same as Court orders in the menu
(function () {
  AgentTools.register({
    name: "read_order",
    description: "The judge signed an order or ruling: what do I have to do and by when? Read the court order: its title, the date entered, the judge, what was granted or denied, each thing it requires (who must do what, by when: a date, within N days of the order, or before the hearing) and the dates it sets (hearing, conference, trial), each with the words in the order. Keep it so its dates wait in To check and go on the calendar once checked. Also lists the orders kept.",
    parameters: { type: "object", properties: {
      read: { type: "string", description: "Exhibit id of the order to read" },
      keep: { type: "boolean", description: "With read: keep it (its dates wait in To check; the ruling goes to After a ruling). Otherwise it's only shown for review" } } },
    edits: true,
    guide: "read_order reads a court order for what it requires and by when; keep: true keeps it so a person checks its dates before they go on the calendar.",
    run: async (args, ctx) => {
      const O = OrderReader, steps = [];
      let read = null;
      if (args.read) {
        const ex = (CaseDocs.exhibits(caseData) || []).find(x => x.id === args.read);
        if (!ex) return ctx.fail(`No exhibit ${args.read}.`);
        const r = await readCourtOrder(ex, { outside: ctx.inPool });
        if (r.error) return ctx.fail(r.error);
        const o = r.reading;
        read = { fields: Object.fromEntries(Object.entries(o.fields).map(([k, v]) => [O.LABELS[k] || k, v])), quotes: o.quotes,
          requirements: o.reqs.map(q => ({ who: q.who, what: q.what, due: O.due(o, q), how: O.dueHow(o, q), quote: q.quote, cite: q.cite })),
          dates: o.dates.map(d => ({ what: d.what, date: d.date, time: d.time, quote: d.quote, cite: d.cite })), readBy: r.readBy };
        steps.push(`Read the order ${ex.id}`);
        if (args.keep) {
          const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
          const k = keepCourtOrder();
          if (k.error) return ctx.fail(k.error);
          steps.push(`Kept it as ${k.order.id}; its dates wait in To check`);
        }
      }
      return { result: { read, note: read && !args.keep ? "Shown for review in Court orders. Call again with keep: true to keep it." : read ? "Its dates go on the calendar once the person checks them against the order in To check." : undefined, orders: O.summary(caseData) },
        step: { text: steps.join("; ") || "Listed the court orders" } };
    }
  });
})();
