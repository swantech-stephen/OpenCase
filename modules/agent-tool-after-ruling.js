// Agent tool for after a ruling against the user, the same as the After a ruling window (open-after-ruling.js).
(function () {
  AgentTools.register({
    name: "after_ruling",
    description: "After the judge rules against the user (an order or a judgment): lists what they can ask for next (reconsideration, alter or amend, new trial, relief from judgment, appeal) and by when, " +
      "counted from the day it was entered, like the After a ruling window. With title and entered_on it records the ruling; grounds adds the errors; draft: true writes the motion. Nothing is filed.",
    parameters: { type: "object", properties: {
      id: { type: "string", description: "An existing ruling (RL1…) to add grounds to or draft" },
      title: { type: "string" }, kind: { type: "string", enum: ["order", "judgment"] },
      entered_on: { type: "string", description: "YYYY-MM-DD, the day it was entered on the docket" }, summary: { type: "string" },
      path: { type: "string", description: "Which motion: reconsider, alter, new-trial, relief, set-aside" },
      grounds: { type: "array", items: { type: "object", properties: { type: { type: "string", enum: Object.keys(AfterRuling.GROUNDS) }, text: { type: "string" } }, required: ["type", "text"] } },
      draft: { type: "boolean" } } },
    edits: true,
    guide: "after_ruling lists the options and time limits after a ruling against the user, records the errors and drafts a motion for reconsideration; it files nothing.",
    run: async (args, ctx) => {
      const view = r => ({ id: r.id, title: r.title, kind: r.kind, enteredOn: r.enteredOn, path: r.path, grounds: r.grounds.length, filedOn: r.filedOn,
        options: AfterRuling.paths(caseData, r).map(p => ({ id: p.id, label: p.label, due: p.due || "check the court's rules", rule: p.cite })) });
      if (!args.id && !args.title) return { result: { ok: true, rulings: AfterRuling.list(caseData).map(view) } };
      const blocked = ctx.claimEdit();
      if (blocked) return ctx.fail(blocked);
      let r;
      if (args.id) {
        r = AfterRuling.find(caseData, args.id);
        if (!r) return ctx.fail(`No ruling ${args.id}.`);
        if (args.path) AfterRuling.edit(caseData, r.id, { path: args.path });
      } else {
        const res = AfterRuling.add(caseData, { title: args.title, kind: args.kind, enteredOn: args.entered_on, summary: args.summary, path: args.path });
        if (res.error) return ctx.fail(res.error);
        r = res.ruling;
      }
      for (const g of args.grounds || []) { const res = AfterRuling.addGround(caseData, r.id, g.type, g.text); if (res.error) return ctx.fail(res.error); }
      if (args.draft) draftAfterRulingMotion(r.id);
      saveCaseState();
      return { result: { ok: true, ...view(r), drafted: !!args.draft }, step: { text: `After the ruling: ${r.title}` } };
    }
  });
})();
