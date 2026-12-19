// Agent tool: expenses by category and tax year (#1071). Calls the same functions as the Payments dialog.
(function () {
  AgentTools.register({
    name: "expenses",
    description: "Money in and out by category for a tax year: totals per category, guessing categories for receipts and bank lines (farm, business or household lists), setting a line's category, adding a cash receipt by hand. Uses the lines in Case -> Payments.",
    parameters: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["summary", "guess", "set_category", "add"], description: "summary reads a year's totals; guess fills in categories; set_category sorts one line; add records a line with no paper" },
        year: { type: "string", description: "Tax year for summary, e.g. 2026 (default: the newest year with lines)" },
        id: { type: "string", description: "Line id from list_payments, for set_category" },
        category: { type: "string", description: "Category name, for set_category or add" },
        date: { type: "string", description: "YYYY-MM-DD, for add" },
        description: { type: "string", description: "What it was, for add" },
        amount: { type: "string", description: "Dollars, for add" },
        kind: { type: "string", enum: ["payment", "deposit"], description: "payment is money out, deposit is money in (add)" }
      },
      required: ["action"]
    },
    edits: true,
    guide: "expenses sorts payment lines into categories and totals a tax year; say the categories are a starting point and the user or their tax preparer decides where items go on a return.",
    run: async (args, ctx) => {
      const action = args.action || "summary";
      if (action === "summary") {
        const year = args.year || Expenses.years(caseData)[0];
        if (!year) return { result: { error: "No payment lines yet. Use find_payments or add one." }, step: { text: "No payment lines yet" } };
        const s = Expenses.yearSummary(caseData, year);
        const m = Damages.money;
        return { result: { year, moneyIn: m(s.income), moneyOut: m(s.expenses), difference: m(s.net), categories: s.byCategory.map(c => ({ category: c.category, lines: c.count, total: m(c.total) })), notSorted: s.unsorted.count, categoryNames: Expenses.categories(expenseMatter()) }, step: { text: `Read ${year}: ${s.byCategory.length} categories, ${s.unsorted.count} not sorted` } };
      }
      const claim = ctx.claimEdit();
      if (claim) return ctx.fail(claim);
      if (action === "guess") {
        const n = guessExpenseCategories();
        return { result: { guessed: n }, step: { text: `Guessed a category for ${n} line${n === 1 ? "" : "s"}` } };
      }
      if (action === "set_category") {
        const l = setExpenseCategory(args.id, args.category || "");
        return l ? { result: { id: l.id, category: l.category }, step: { text: `Sorted ${l.description} under ${l.category || "not sorted"}` } } : ctx.fail("No payment line with that id. Use list_payments.");
      }
      if (action === "add") {
        const out = addPaymentByHand(args);
        return out.error ? ctx.fail(out.error) : { result: { id: out.added.id }, step: { text: `Added ${out.added.description}` } };
      }
      return ctx.fail("Unknown action.");
    }
  });
})();
