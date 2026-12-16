// Agent tools to enforce a court order (#544), the same as the Enforce a court order window
(function () {
  AgentTools.register({
    name: "enforce_order",
    description: "Enforce a court order the other side isn't following (motion to enforce, contempt): the orders being tracked, what each required and by when, what they did or didn't do with the proof, and what's missing before filing. Also lists documents that look like orders. Read only.",
    parameters: { type: "object", properties: { order: { type: "string", description: "An order id (O1) or title; leave out for all" } } },
    edits: false,
    guide: "enforce_order shows tracked court orders, their violations and what's missing before a motion to enforce.",
    run: async (args) => {
      const orders = args.order ? [EnforceOrders.get(caseData, args.order)].filter(Boolean) : EnforceOrders.list(caseData);
      return { result: {
        orders: orders.map(o => ({ ...o, status: EnforceOrders.status(caseData, o.id) })),
        documentsThatLookLikeOrders: EnforceOrders.suggestedOrders(caseData), check: EnforceOrders.CHECK
      } };
    }
  });
  AgentTools.register({
    name: "track_order_violation",
    description: "Track a court order the other side isn't following: add the order, list what it required with due dates, log what they did or didn't do with the proof (document ids), record asking them to comply, and draft the motion to enforce or for contempt with a proposed order.",
    parameters: { type: "object", properties: {
      order: { type: "string", description: "Existing order id or title; leave out to add a new one with title" },
      title: { type: "string" }, docId: { type: "string", description: "The order's document id" }, enteredOn: { type: "string", description: "YYYY-MM-DD" },
      discovery: { type: "boolean", description: "The order is about discovery" },
      requirements: { type: "array", items: { type: "object", properties: { text: { type: "string" }, dueOn: { type: "string" } }, required: ["text"] } },
      violation: { type: "object", properties: { requirement: { type: "string", description: "Requirement id, e.g. R1" }, on: { type: "string" }, text: { type: "string" }, evidence: { type: "array", items: { type: "string" } } } },
      conferral: { type: "object", properties: { on: { type: "string" }, how: { type: "string" }, result: { type: "string" } } },
      draft: { type: "string", enum: ["enforce", "contempt"], description: "Draft this motion and its proposed order now" } } },
    edits: true,
    guide: "track_order_violation adds an order, its requirements and violations, and drafts the motion to enforce or for contempt.",
    run: async (args, ctx) => {
      { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      const done = [];
      let o = args.order ? EnforceOrders.get(caseData, args.order) : null;
      if (args.order && !o) return ctx.fail(`No order "${args.order}". Call enforce_order to see them.`);
      if (!o) {
        const r = changeEnforcement("addOrder", { title: args.title, docId: args.docId, enteredOn: args.enteredOn, discovery: args.discovery });
        if (r.error) return ctx.fail(r.error);
        o = r.order; done.push(`added ${o.id}`);
      } else {
        const fields = {};
        ["title", "docId", "enteredOn", "discovery"].forEach(k => { if (args[k] !== undefined) fields[k] = args[k]; });
        if (Object.keys(fields).length) changeEnforcement("setOrder", o.id, fields);
      }
      (args.requirements || []).forEach(r => { const x = changeEnforcement("addRequirement", o.id, r); if (!x.error) done.push(`required ${x.requirement.id}`); });
      if (args.violation) {
        const x = changeEnforcement("logViolation", o.id, args.violation.requirement, args.violation);
        if (x.error) return ctx.fail(x.error);
        done.push(`logged ${x.violation.id} on ${args.violation.requirement}`);
      }
      if (args.conferral) { changeEnforcement("setOrder", o.id, { conferral: args.conferral }); done.push("recorded conferral"); }
      let drafted = null;
      if (args.draft) { const d = draftEnforcementMotion(o.id, { kind: args.draft }); drafted = [d.motion.title, d.proposedOrder.title]; done.push("drafted"); }
      return { result: { order: EnforceOrders.get(caseData, o.id), status: EnforceOrders.status(caseData, o.id), changes: done, drafted },
        step: { text: `Order ${o.id}: ${done.join(", ") || "no change"}` } };
    }
  });
})();
