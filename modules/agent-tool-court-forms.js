// Agent tool for court forms (issue #311): the same functions as the Court forms window.
AgentTools.register({
  name: "fill_court_form",
  description: "Lists the court forms kept with the case, or shows one form's fields and what goes in each (from the case, typed in, or still blank). With `values`, saves them as the form's draft. The person saves the filled PDF with the window's button.",
  parameters: {
    type: "object",
    properties: {
      form: { type: "string", description: "The form's title or id. Leave out to list the forms." },
      values: { type: "object", description: "Field name → value to save in the draft (text, or true/false for check boxes)", additionalProperties: true }
    }
  },
  edits: true,
  guide: "fill_court_form: list court forms, show a form's fields, or save values into its draft; never guess facts you don't have",
  run: async (args, ctx) => {
    if (!args.form) {
      const forms = CourtForms.list(ctx.caseData);
      return { result: forms.map(f => ({ id: f.id, title: f.title, fields: f.fields.length, newerVersion: CourtForms.outdated(f) })), step: `Listed ${forms.length} court form(s)` };
    }
    const p = courtFormPlan(args.form);
    if (!p) return ctx.fail(`No court form named "${args.form}". Add it under New document → Court forms.`);
    if (args.values && Object.keys(args.values).length) {
      const unknown = Object.keys(args.values).filter(n => !p.form.fields.some(f => f.name === n));
      if (unknown.length) return ctx.fail(`These aren't fields of ${p.form.title}: ${unknown.join(", ")}`);
      { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      const merged = { ...CourtForms.valuesOf(p.rows), ...args.values };
      saveCourtFormValues(p.form.id, merged);
      const after = courtFormPlan(p.form.id);
      return { result: { saved: Object.keys(args.values), stillBlank: CourtForms.unfilled(after.rows).map(r => r.name) }, step: `Saved ${Object.keys(args.values).length} value(s) in ${p.form.title}` };
    }
    return {
      result: { title: p.form.title, newerVersion: CourtForms.outdated(p.form), fields: p.rows.map(r => ({ name: r.name, type: r.type, options: r.options.length ? r.options : undefined, value: r.value, from: r.from || "blank" })) },
      step: `Read the fields of ${p.form.title}`
    };
  }
});
