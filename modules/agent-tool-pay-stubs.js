// Agent tool for reading pay stubs (#1182), the same as Read pay stubs in the menu and in Unpaid wages
(function () {
  AgentTools.register({
    name: "pay_stubs",
    description: "Pay stubs (paychecks, earnings statements): find the stubs in the case, read their pay period, regular and overtime hours, rate, gross and net pay, list them, and line up the hours paid by week next to the hours worked to show weeks worked but not paid. Confirmed stubs can fill unpaid wages.",
    parameters: { type: "object", properties: {
      action: { type: "string", enum: ["list", "read", "compare", "apply"], description: "list: stubs found and read; read: read stubs (all unread, or the exhibits named); compare: by week, hours worked vs hours on stubs; apply: fill unpaid wages from confirmed stubs" },
      exhibits: { type: "array", items: { type: "string" }, description: "Exhibit labels to read, e.g. [\"Ex. 12\"]; leave out to read every unread stub" },
      from: { type: "string", description: "Only stubs whose period ends on or after this date (YYYY-MM-DD)" },
      to: { type: "string", description: "Only stubs whose period starts on or before this date (YYYY-MM-DD)" } } },
    edits: true,
    guide: "pay_stubs reads pay stubs into hours and pay by week and compares them with hours worked; the person confirms each stub before it is used.",
    run: async (args, ctx) => {
      const action = args.action || "list";
      const inRange = s => (!args.from || !s.periodEnd || s.periodEnd >= args.from) && (!args.to || !s.periodStart || s.periodStart <= args.to);
      const label = uid => (CaseDocs.exhibits(caseData).find(x => x.uid === uid) || {}).id || "";
      const listOut = () => PayStubs.list(caseData).filter(inRange).map(s => ({ ...s, exhibit: label(s.exhibitUid), line: PayStubs.line(s) }));
      if (action === "read") {
        const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
        const want = (Array.isArray(args.exhibits) ? args.exhibits : []).map(x => String(x).trim().toLowerCase()).filter(Boolean);
        const cand = payStubCandidates().filter(x => (want.length ? want.includes(String(x.ex.id).toLowerCase()) : !x.stub));
        if (!cand.length) return ctx.fail(want.length ? "None of those exhibits were found." : "No unread pay stubs in the case. Upload them in Read pay stubs.");
        const read = [];
        for (const c of cand) { const r = await readPayStub(c.ex, { outside: ctx.inPool }); if (!r.error) read.push(PayStubs.line(r.stub)); }
        saveCaseState();
        return { result: { read, note: "Each stub needs the person to check it against the image and confirm it (Read pay stubs) before it's used." }, step: { text: `Read ${read.length} pay stub${read.length === 1 ? "" : "s"}` } };
      }
      const work = payStubWorked();
      if (action === "compare") {
        const rows = PayStubs.compare(caseData, { weekStart: work.weekStart, worked: work.worked }).filter(r => (!args.from || r.weekOf >= args.from) && (!args.to || r.weekOf <= args.to));
        return { result: { hoursFrom: work.from || "none logged", weeks: rows, weeksWorkedMoreThanPaid: rows.filter(r => r.gap > 0.01).map(r => ({ weekOf: r.weekOf, worked: r.worked, onStubs: r.paidHours, more: r.gap })), unconfirmed: PayStubs.list(caseData).filter(s => s.status !== "confirmed").length } };
      }
      if (action === "apply") {
        const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
        const r = PayStubs.apply(caseData, WageClaim, { weekStart: work.weekStart, worked: work.worked });
        if (!r.weeks.length) return ctx.fail(r.errors[0] || "No confirmed stubs yet; the person confirms each in Read pay stubs.");
        saveCaseState();
        return { result: r, step: { text: `Filled ${r.weeks.length} week${r.weeks.length === 1 ? "" : "s"} of unpaid wages from pay stubs` } };
      }
      return { result: { stubs: listOut(), unread: payStubCandidates().filter(x => !x.stub).map(x => x.ex.id) } };
    }
  });
})();
