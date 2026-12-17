// Agent tool for unpaid invoices (#893), the same as Unpaid invoices in the menu
(function () {
  AgentTools.register({
    name: "unpaid_invoice",
    description: "Unpaid invoices: a freelancer, contractor or small business owed money by a client for work done who won't pay. Records the client, the agreement (contract, emails or spoken), each invoice and payment, proof the work was done, " +
      "late fees the agreement allows, a state freelance-protection law (New York Freelance Isn't Free Act, Illinois, California) and the time limit to sue on the contract. Drafts a statement of account, a final demand letter and a small claims worksheet.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ client, clientContact, state (two letters), agreement: written|email|verbal, agreedOn, work, lateFeePct (percent a month), freelancer (true/false), demandSentOn, demandDays, notes }" },
      add_invoices: { type: "array", items: { type: "object" }, description: "[{ number, date, amount (dollars), dueOn, note }]" },
      add_payments: { type: "array", items: { type: "object" }, description: "[{ on, amount (dollars), invoiceId, note }]" },
      add_proof: { type: "array", items: { type: "object" }, description: "[{ what, on }]" },
      remove: { type: "object", description: "{ list: invoices|payments|proof, id }" },
      draft: { type: "string", enum: ["statement", "demand", "worksheet"], description: "Draft the statement of account, the final demand or the small claims worksheet" } } },
    edits: true,
    guide: "unpaid_invoice handles money owed for work done: invoices, payments, the balance, late fees, freelance laws and a demand. A debt collector after the user is debt_collectors.",
    run: async (args, ctx) => {
      const U = UnpaidInvoice, steps = [];
      if (args.set || args.add_invoices || args.add_payments || args.add_proof || args.remove || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) {
        const s = { ...args.set }; ["lateFeePct", "demandDays"].forEach(k => { if (typeof s[k] === "number") s[k] = String(s[k]); });
        const r = U.set(caseData, s); if (r.error) return ctx.fail(r.error); steps.push("Updated the unpaid invoice record");
      }
      const each = (list, fn, label) => { for (const x of Array.isArray(list) ? list : []) { const r = fn(caseData, { ...(x || {}), ...(x && x.amount != null ? { amount: String(x.amount) } : {}) }); if (r.error) return r.error; } if (list?.length) steps.push(`Added ${list.length} ${label}`); return ""; };
      const bad = each(args.add_invoices, U.addInvoice, "invoice(s)") || each(args.add_payments, U.addPayment, "payment(s)") || each(args.add_proof, U.addProof, "proof item(s)");
      if (bad) return ctx.fail(bad);
      if (args.remove) { const r = U.remove(caseData, args.remove.list, args.remove.id); if (r.error) return ctx.fail(r.error); steps.push("Removed an item"); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftUnpaidInvoiceDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: U.read(caseData), account: U.account(caseData), dates: U.dates(caseData), freelanceLaw: U.freelanceLaw(caseData), warnings: U.warnings(caseData), drafted, note: "Amounts are in cents." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
