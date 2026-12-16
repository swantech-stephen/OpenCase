// Agent tool: judgment_collection reads the judgment's balance (interest and payments) and the collection steps the
// rules list, and can record the judgment or a payment, like the Collect a judgment window.
AgentTools.register({
  name: "judgment_collection",
  description: "Collect a judgment after winning: the judgment amount, post-judgment interest, payments received, the balance owed, and the collection steps (lien, garnishment, levy, post-judgment discovery, renewal). Can record the judgment or a payment.",
  parameters: { type: "object", properties: {
    amount: { type: "string", description: "The judgment amount, to record it" }, entered_on: { type: "string", description: "YYYY-MM-DD" },
    against: { type: "string" }, rate: { type: "number", description: "Interest, percent a year" }, rate_source: { type: "string" },
    payment: { type: "object", properties: { on: { type: "string" }, amount: { type: "string" }, note: { type: "string" } }, description: "A payment received" }
  } },
  edits: true,
  guide: "judgment_collection: the judgment's balance with interest and payments, and the collection steps; can record the judgment or a payment.",
  run: async (args, ctx) => {
    const J = JudgmentCollection;
    const fields = {};
    if (args.amount != null) fields.amount = args.amount;
    if (args.entered_on) fields.enteredOn = args.entered_on;
    if (args.against) fields.against = args.against;
    if (args.rate != null) fields.rate = args.rate;
    if (args.rate_source) fields.rateSource = args.rate_source;
    if (Object.keys(fields).length || args.payment) {
      { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      J.set(caseData, fields);
      if (args.payment) { const out = J.addPayment(caseData, args.payment); if (out.error) return ctx.fail(out.error); }
      saveCaseState();
    }
    const j = J.state(caseData);
    const b = J.balance(caseData);
    const s = J.steps(caseData);
    return {
      result: {
        against: j.against || "", entered_on: j.enteredOn || "", amount: J.money(j.amount), costs: J.money(j.costs), rate: j.rate || 0, rate_source: j.rateSource || s.rules.rate,
        balance: J.money(b.balance), interest: J.money(b.interest), paid: J.money(b.paid), payments: b.rows.map(r => `${r.on}: ${J.money(r.amount)}`),
        steps: s.steps.map(x => `${x.title}${x.cite ? ` (${x.cite})` : ""}${x.done ? `: done ${x.done}` : ""}`),
        renew_by: s.renewal ? `${s.renewal.due} (${s.renewal.cite})` : "", note: "Rules entered from memory; information, not legal advice."
      },
      step: `Judgment balance ${J.money(b.balance)}`
    };
  }
});
