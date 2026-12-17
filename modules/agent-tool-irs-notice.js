// Agent tool for an IRS notice (#871), the same as IRS notice in the menu
(function () {
  AgentTools.register({
    name: "irs_notice",
    description: "An IRS notice or letter: CP2000, CP14, CP504, a final notice of intent to levy (LT11, Letter 1058), a notice of deficiency (90-day letter), a math error, an audit, back taxes or a tax bill. " +
      "Says what the notice means, the response date, the Tax Court petition deadline, the collection due process hearing deadline, payment plans, offer in compromise, the Taxpayer Advocate and tax clinics. " +
      "Drafts a response letter with the documents, a request for more time and a Form 12153 worksheet.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ notice: CP2000|CP14|CP501|CP504|LT11|CP3219A|CP12|L525|L5071C|other, noticeDate, responseBy, taxYear, amount (dollars), changed, abroad, agree: all|part|none, plan: pay|short|installment|oic|cnc, responseSentOn, extensionAskedOn, petitionFiledOn, cdpRequestedOn, tasContacted, litcContacted, notes }" },
      add: { type: "array", description: "Documents to send", items: { type: "string" } },
      remove: { type: "string", description: "Document id to remove" },
      draft: { type: "string", enum: ["response", "extension", "cdp"], description: "Draft the response, the request for more time or the hearing request worksheet" } } },
    edits: true,
    guide: "irs_notice handles letters and notices from the IRS: what they mean, the deadlines (Tax Court, collection hearing) and responses.",
    run: async (args, ctx) => {
      const I = IrsNotice, steps = [];
      if (args.set || args.add || args.remove || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) {
        const f = { ...args.set }; ["amount", "taxYear"].forEach(k => { if (k in f) f[k] = String(f[k]); });
        const r = I.set(caseData, f); if (r.error) return ctx.fail(r.error); steps.push("Updated the IRS notice record");
      }
      for (const x of Array.isArray(args.add) ? args.add : []) { const r = I.addDoc(caseData, { what: typeof x === "string" ? x : x && x.what }); if (r.error) return ctx.fail(r.error); }
      if (Array.isArray(args.add) && args.add.length) steps.push(`Added ${args.add.length} document${args.add.length === 1 ? "" : "s"}`);
      if (args.remove) { const r = I.removeDoc(caseData, args.remove); if (r.error) return ctx.fail(r.error); steps.push("Removed a document"); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftIrsNoticeDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      const rec = I.read(caseData);
      return { result: { record: { ...rec, amount: I.money(rec.amount) }, dates: I.dates(caseData), warnings: I.warnings(caseData), drafted }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
