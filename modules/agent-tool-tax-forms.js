// Agent tool for tax forms received, the same as Records → Tax forms received (#1200): read a W-2, 1099 or 1098 from
// an exhibit into its boxes, list a year's forms, fix a box, confirm. ID numbers stay as their last 4 digits.
(function () {
  AgentTools.register({
    name: "tax_forms",
    description: "Tax forms received: read a W-2, 1099 (NEC, MISC, INT, DIV, G, K, R), 1098, 1098-E or 1098-T from an exhibit into its boxes with the page's words, " +
      "list a year's forms with totals, fix a box, and confirm a form so the tax-time packet lists it. Records only, not tax advice.",
    parameters: { type: "object", properties: {
      read: { type: "string", description: "Exhibit to read, e.g. \"Exhibit 4\"; or \"all\" for every exhibit that looks like a tax form" },
      year: { type: "string", description: "List the forms for this year, like 2025" },
      set_box: { type: "object", description: "Fix or add a box on a form that isn't confirmed", properties: { id: { type: "string" }, box: { type: "string" }, amount: { type: "string" } }, required: ["id", "box", "amount"] },
      confirm: { type: "string", description: "Form id to confirm, e.g. TF2, after its boxes were checked with the person" } } },
    edits: true,
    guide: "tax_forms reads W-2s, 1099s and 1098s from exhibits into their boxes (each with the page's words) and lists a year's forms; confirm only after the person checked the boxes; no tax advice.",
    run: async (args, ctx) => {
      const editing = args.read || args.set_box || args.confirm;
      if (editing) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      const steps = [], all = CaseDocs.exhibits(caseData) || [];
      let read = [];
      if (args.read) {
        const exs = /^all$/i.test(String(args.read).trim()) ? taxFormCandidates().filter(x => !x.form).map(x => x.ex)
          : [all.find(x => String(x.id).toLowerCase() === String(args.read).trim().toLowerCase() || String(x.id).toLowerCase() === `exhibit ${String(args.read).trim()}`.toLowerCase())].filter(Boolean);
        if (!exs.length) return ctx.fail(/^all$/i.test(String(args.read).trim()) ? "No unread exhibits look like tax forms." : `No exhibit ${args.read}.`);
        const rs = await Promise.all(exs.map(ex => readTaxForm(ex, { outside: ctx.inPool })));
        read = rs.map((r, i) => r.error ? { exhibit: exs[i].id, error: r.error } : { exhibit: exs[i].id, id: r.form.id, form: TaxForms.summaryLine(r.form), boxes: r.form.boxes.map(b => ({ box: b.box, label: b.label, amount: TaxForms.money(b.amount), quote: b.quote, page: b.cite })), ...(r.duplicateOf ? { looks_like_same_form_as: r.duplicateOf } : {}), ...(r.kept ? { kept: "already confirmed" } : {}) });
        steps.push(`Read ${read.filter(r => !r.error).length} tax form${read.length === 1 ? "" : "s"}`);
      }
      if (args.set_box) {
        const f = TaxForms.get(caseData, args.set_box.id);
        if (!f) return ctx.fail(`No form ${args.set_box.id}.`);
        const box = String(args.set_box.box).replace(/^box\s*/i, "").toLowerCase(), i = f.boxes.findIndex(b => b.box === box);
        const r = i >= 0 ? TaxForms.setBox(caseData, f.id, i, { amount: args.set_box.amount }) : TaxForms.setBox(caseData, f.id, -1, { box, amount: args.set_box.amount });
        if (r.error) return ctx.fail(r.error);
        steps.push(`Set box ${box} on ${f.id}`);
      }
      if (args.confirm) { const r = TaxForms.confirm(caseData, args.confirm); if (r.error) return ctx.fail(r.error); steps.push(`Confirmed ${args.confirm}`); }
      if (editing) saveCaseState();
      const year = String(args.year || TaxForms.years(caseData).sort().reverse()[0] || "");
      const y = year ? TaxForms.forYear(caseData, year) : null;
      const result = { ...(read.length ? { read } : {}), year, forms: TaxForms.list(caseData).filter(f => !year || f.year === year).map(f => ({ id: f.id, line: TaxForms.summaryLine(f) })),
        totals: y ? y.byForm.map(o => ({ form: o.form, count: o.count, boxes: o.boxes.map(b => `box ${b.box} ${b.label}: ${TaxForms.money(b.total)}`) })) : [], to_check: y ? y.unconfirmed : 0, possibly_same_form_twice: y ? y.duplicates : [], note: TaxForms.NOTE };
      return { result, step: steps.join("; ") || `Listed ${result.forms.length} tax form${result.forms.length === 1 ? "" : "s"}${year ? ` for ${year}` : ""}` };
    }
  });
})();
