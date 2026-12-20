// Agent tool for reading medical bills and EOBs (#1189), the same as Medical bills → Read them in the menu
(function () {
  AgentTools.register({
    name: "read_medical_bills",
    description: "Read itemized hospital and doctor bills and insurance Explanation of Benefits (EOB) pages in the exhibits into lines (date of service, code, billed, allowed, plan paid, what the patient may owe), list the readings, confirm one so its lines go into Medical bills, match a bill to its EOB, point out lines billed twice or a balance higher than the EOB's patient share, and copy a bill's lines with their pages to the damages list.",
    parameters: { type: "object", properties: {
      action: { type: "string", enum: ["list", "read", "confirm", "match", "to_damages"], description: "list: the readings and bills; read: read every bill and EOB page in the exhibits; confirm: confirm readingId (the person should have checked it); match: a bill's lines next to its EOB, with checks; to_damages: add billId's lines to Damages" },
      readingId: { type: "string", description: "R1, R2…" },
      billId: { type: "string", description: "B1, B2…" },
      use: { type: "string", enum: ["owes", "billed"], description: "For to_damages: the EOB's patient share where matched (owes), or the amount billed" },
      use_ai: { type: "boolean", description: "For read: use the AI model on each page (default when AI is set up)" } }, required: ["action"] },
    edits: true,
    guide: "read_medical_bills reads bill and EOB pages in the exhibits into lines for the person to check, matches bills to EOBs and adds them to Damages.",
    run: async (args, ctx) => {
      const R = MedBillRead, a = args.action || "list";
      if (a !== "list" && a !== "match") { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      const brief = r => ({ id: r.id, cite: r.cite, kind: r.kind, provider: r.provider, account: r.account, confirmed: r.confirmed, billId: r.billId, lines: r.lines });
      if (a === "read") {
        const r = await readMedicalBillsInExhibits({ useModel: args.use_ai == null ? !!window.aiAvailable : !!args.use_ai, outside: ctx.inPool });
        return { result: { ...r, readings: R.readings(caseData).filter(x => !x.confirmed).map(brief), note: "The person should check each reading against its page before it is confirmed." }, step: { text: `Read ${r.read} bill and EOB page${r.read === 1 ? "" : "s"}` } };
      }
      if (a === "confirm") {
        const r = R.confirm(caseData, args.readingId);
        if (r.error) return ctx.fail(r.error);
        saveCaseState();
        return { result: { reading: brief(r.reading), billId: r.bill.id }, step: { text: `Confirmed ${r.reading.cite} into ${r.bill.provider}` } };
      }
      if (a === "match") {
        const bill = MedicalBills.find(caseData, args.billId);
        if (!bill) return ctx.fail(`No bill ${args.billId}.`);
        const m = R.match(bill);
        return { result: { pairs: m.pairs.map(p => ({ line: p.line, eob: p.eob })), eobOnly: m.eobOnly, patientShare: m.share, checks: R.checks(bill).map(x => x.text) } };
      }
      if (a === "to_damages") {
        const r = R.toDamages(caseData, args.billId, { use: args.use || "owes" });
        if (r.error) return ctx.fail(r.error);
        if (r.added.length) saveCaseState();
        return { result: { added: r.added.map(d => `${d.description} ${Damages.money(d.amount)} (${d.cite})`) }, step: { text: `Added ${r.added.length} line${r.added.length === 1 ? "" : "s"} to Damages` } };
      }
      return { result: { readings: R.readings(caseData).map(brief), pages: medicalBillPages().map(p => p.cite), bills: MedicalBills.bills(caseData).map(b => ({ id: b.id, provider: b.provider, lines: (b.lines || []).length, eobLines: (b.eob || []).length, checks: R.checks(b).map(x => x.text) })) } };
    }
  });
})();
