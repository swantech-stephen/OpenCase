// Agent tools for Case -> Payments (open-payments.js): read the payment trail and its flags, find payments in the
// exhibits, and send chosen lines to Damages. Each calls the same function as the screen's buttons.
(function () {
  AgentTools.register({
    name: "list_payments",
    description: "Reads the payment trail (payments, deposits, invoices and receipts from bank statements and bills, each with its exhibit page) and its flags: invoices with no payment, receipts that match nothing, possible double payments and missing statement months.",
    parameters: { type: "object", properties: {
      search: { type: "string", description: "Only lines whose description has these words, e.g. a payee" },
      from: { type: "string", description: "YYYY-MM-DD" }, to: { type: "string", description: "YYYY-MM-DD" },
      direction: { type: "string", enum: ["in", "out"], description: "in: deposits; out: payments" } } },
    edits: false,
    guide: "list_payments reads the payment trail and flags; cite each line's exhibit page.",
    run: async (args = {}) => {
      const lines = Payments.filter(Payments.trail(caseData), { q: args.search || "", from: args.from || "", to: args.to || "", dir: args.direction || "" }).map(l => ({ id: l.id, date: l.date, description: l.description, kind: Payments.KINDS[l.kind], amount: Damages.money(l.amount), cite: l.cite }));
      const flags = Payments.flags(caseData).map(f => f.text);
      return { result: { lines, flags }, step: { text: `Read ${lines.length} payment lines and ${flags.length} flags` } };
    }
  });

  AgentTools.register({
    name: "find_payments",
    description: "Reads every exhibit's text for bank and card statement lines (transactions), invoice totals and receipts and adds them to the payment trail (Case -> Payments). Lines already there are skipped, and so are lines with the same date and amount from another page (possible duplicates). use_ai reads statement pages with the AI model, for scanned or messy statements; left out, the Reader bench's kept choice decides.",
    parameters: { type: "object", properties: { use_ai: { type: "boolean", description: "Read statement pages with the AI model instead of the text reader" } } },
    edits: true,
    guide: "find_payments fills the payment trail from the exhibits' text; then list_payments.",
    run: async (args, ctx) => {
      const claim = ctx.claimEdit();
      if (claim) return ctx.fail(claim);
      const { added, maybe, checks = [] } = await findPaymentsInExhibits({ ...(args.use_ai == null ? {} : { useModel: !!args.use_ai }), outside: ctx.inPool });
      const off = checks.filter(c => !c.ok);
      return { result: { added: added.length, skippedPossibleDuplicates: maybe, note: maybe ? "Lines with the same date and amount as one already in the trail were skipped; the person can add them from Payments → Find in exhibits." : undefined,
        balances: checks.length ? checks.map(c => c.text) : undefined,
        checkThese: off.length ? `${off.length} statement${off.length === 1 ? "" : "s"} didn't add up to the closing balance; tell the person which, so they check those pages (a row is missing or misread).` : undefined }, step: { text: `Found ${added.length} payment line${added.length === 1 ? "" : "s"} in the exhibits` } };
    }
  });

  AgentTools.register({
    name: "add_payments_to_damages",
    description: "Adds payment trail lines (by id, from list_payments) to Damages under a category, each with its exhibit citation. Lines already in Damages are skipped.",
    parameters: {
      type: "object",
      properties: { ids: { type: "array", items: { type: "string" } }, category: { type: "string", description: "One of the Damages categories, e.g. Repair and replacement, Out-of-pocket" } },
      required: ["ids"]
    },
    edits: true,
    guide: "add_payments_to_damages moves proven payments into Damages; only money the user paid because of the other side's conduct.",
    run: async (args, ctx) => {
      const claim = ctx.claimEdit();
      if (claim) return ctx.fail(claim);
      const added = addPaymentsToDamages(args.ids || [], args.category || "Out-of-pocket");
      return { result: { added: added.map(l => `${l.description} ${Damages.money(l.amount)} (${l.cite})`) }, step: { text: `Added ${added.length} line${added.length === 1 ? "" : "s"} to Damages` } };
    }
  });
})();
