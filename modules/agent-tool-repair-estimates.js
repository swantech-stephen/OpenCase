// Agent tool for repair estimates (#1203), the same as Repair estimates in the menu
(function () {
  if (!window.AgentTools) return;
  const summary = est => { const k = RepairEstimates.check(est), m = RepairEstimates.money;
    return { id: est.id, writer: est.writer, date: est.date, cite: est.cite, total: m(est.total), linesAddUpTo: m(k.linesSum), addsUp: k.ok, problems: k.problems,
      lines: est.lines.map(l => ({ desc: l.desc, amount: m(l.amount), hours: l.hours || undefined, rate: l.rate ? m(l.rate) : undefined, cite: l.cite })), attachedTo: RepairEstimates.attachedLabel(caseData, est) || undefined }; };
  AgentTools.register({
    name: "repair_estimates",
    description: "Read a repair estimate or quote (auto body shop, contractor, roofer, insurance adjuster) from an exhibit into its line items, labor hours and totals; check that the estimate adds up; compare two estimates line by line (the shop's estimate against the insurer's); and attach an estimate to the vehicle claim, contractor dispute, home insurance claim or tenant repair it's for.",
    parameters: { type: "object", properties: {
      read: { type: "string", description: "Read an estimate exhibit (its id, like EX-3), or \"all\" for every exhibit that looks like one" },
      compare: { type: "array", items: { type: "string" }, description: "Two estimate ids, like [\"RE1\", \"RE2\"]: lines priced differently, lines in only one, and the total difference" },
      attach: { type: "object", description: "{ id: RE1, to: vehicle|contractor|property|tenant, ref?: visit, defect or problem id, or \"new\" for a new contractor defect }" } } },
    edits: true,
    guide: "repair_estimates reads estimate exhibits into lines and totals (read), checks they add up, compares two (compare) and attaches one to a claim (attach).",
    run: async (args, ctx) => {
      const reads = [];
      if (args.read || args.attach) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.read) {
        const all = CaseDocs.exhibits(caseData) || [], q = String(args.read).trim().toLowerCase();
        const want = q === "all" ? repairEstimateCandidates().filter(x => !x.estimate).map(x => x.ex) : all.filter(x => String(x.id).toLowerCase() === q);
        if (!want.length) return ctx.fail(q === "all" ? "No unread exhibits look like estimates." : `No exhibit ${args.read}.`);
        for (const ex of want) { const r = await readRepairEstimate(ex, { outside: ctx.inPool }); reads.push(r.error ? { exhibit: ex.id, error: r.error } : { exhibit: ex.id, estimate: r.estimate.id }); }
      }
      let attached = null;
      if (args.attach) {
        const a = args.attach || {}, r = attachRepairEstimate(a.id, a.to, a.ref == null ? "" : String(a.ref));
        if (r.error) return ctx.fail(`${r.error} Places it can go: ${RepairEstimates.targets(caseData).map(t => `${t.kind}${t.ref ? `:${t.ref}` : ""} (${t.label})`).join("; ") || "none yet"}.`);
        attached = r.label;
      }
      let comparison;
      if (Array.isArray(args.compare) && args.compare.length === 2) {
        const [a, b] = args.compare.map(id => RepairEstimates.get(caseData, id));
        if (!a || !b) return ctx.fail("compare takes two estimate ids, like [\"RE1\", \"RE2\"].");
        const c = RepairEstimates.compare(a, b), m = RepairEstimates.money;
        comparison = { totalDifference: m(c.totalDiff), pricedDifferently: c.priced.map(x => ({ line: x.a.desc, first: m(x.a.amount), second: m(x.b.amount) })), onlyInFirst: c.onlyA.map(l => `${l.desc} ${m(l.amount)}`), onlyInSecond: c.onlyB.map(l => `${l.desc} ${m(l.amount)}`) };
      }
      const estimates = RepairEstimates.list(caseData).map(summary);
      return { result: { reads, estimates, comparison, attached, placesToAttach: RepairEstimates.targets(caseData).map(t => ({ to: t.kind, ref: t.ref, label: t.label })) },
        step: args.read ? { text: `Read ${reads.filter(r => !r.error).length} estimate(s)` } : attached ? { text: `Attached an estimate to ${attached}` } : undefined };
    }
  });
})();
