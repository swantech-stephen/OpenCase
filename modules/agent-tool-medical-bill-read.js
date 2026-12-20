// Agent tool for reading medical bills and EOBs (#1189), the same as Medical bills → Read them in the menu
(function () {
  AgentTools.register({
    name: "read_medical_bills",
    description: "Read itemized hospital and doctor bills and insurance Explanation of Benefits (EOB) pages in the exhibits into lines (date of service, code, billed, allowed, plan paid, what the patient may owe), list the readings, confirm one so its lines go into Medical bills, match a bill to its EOB, list lines the plan denied with their remark or denial codes and start a health appeal for one, point out lines billed twice or a balance higher than the EOB's patient share, and copy a bill's lines with their pages to the damages list.",
    parameters: { type: "object", properties: {
      action: { type: "string", enum: ["list", "read", "confirm", "match", "denials", "appeal", "to_damages"], description: "denials: EOB lines the plan denied, with the claim number and remark; appeal: start the health appeal for eobId on billId with its claim, service and reason filled in; list: the readings and bills; read: read every bill and EOB page in the exhibits; confirm: confirm readingId (the person should have checked it); match: a bill's lines next to its EOB, with checks; to_damages: add billId's lines to Damages" },
      readingId: { type: "string", description: "R1, R2…" },
      billId: { type: "string", description: "B1, B2…" },
      eobId: { type: "string", description: "For appeal: the denied EOB line (E1, E2…), from denials" },
      use: { type: "string", enum: ["owes", "billed"], description: "For to_damages: the EOB's patient share where matched (owes), or the amount billed" },
      use_ai: { type: "boolean", description: "For read: use the AI model on each page (default when AI is set up)" } }, required: ["action"] },
    edits: true,
    guide: "read_medical_bills reads bill and EOB pages in the exhibits into lines for the person to check, matches bills to EOBs, lists denied EOB lines and starts a health appeal for one, and adds them to Damages.",
    run: async (args, ctx) => {
      const R = MedBillRead, a = args.action || "list";
      if (a !== "list" && a !== "match" && a !== "denials") { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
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
      if (a === "denials") return { result: { denials: R.denials(caseData) } };
      if (a === "appeal") {
        const d = R.denials(caseData).find(x => x.billId === args.billId && x.eobId === args.eobId);
        if (!d) return ctx.fail(`No denied EOB line ${args.eobId} on ${args.billId}. Use action denials to list them.`);
        const r = await startHealthAppealFromDenial(d, { ask: false });
        if (r.error) return ctx.fail(r.error);
        return { result: { healthAppeal: r.record, note: "The person decides whether to send an appeal; health_appeal drafts the letter." }, step: { text: `Started a health appeal for ${d.description || d.code} on ${d.date}` } };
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
