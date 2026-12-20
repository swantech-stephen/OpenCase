// Agent tool for debt collector letters and calls (#823), the same as Debt collector letters in the menu
(function () {
  AgentTools.register({
    name: "debt_collectors",
    description: "A debt collector is calling or sending letters (before any lawsuit): list each collector and its validation notice, the 30-day window to dispute and ask for validation, log calls, texts and letters, flag contacts the FDCPA limits (before 8am or after 9pm, after a stop letter, to family or work, more than 7 calls a week), and draft the dispute, a stop or writing-only letter, or a complaint summary for the CFPB.",
    parameters: { type: "object", properties: {
      add_collector: { type: "object", description: "{ name, account, amount, creditor, noticeReceivedOn, disputedOn, validatedOn, stopSentOn, writingOnly }" },
      update_collector: { type: "object", description: "{ id, ...fields as in add_collector }" },
      add_contact: { type: "object", description: "{ collectorId, at: YYYY-MM-DDTHH:MM, how: call|voicemail|text|email|letter|visit, who: me|work|family|neighbor|employer, note }" },
      draft: { type: "string", enum: ["dispute", "stop", "writing", "complaint"], description: "Draft the dispute and validation request, a stop-contact letter, a writing-only letter (each with collector_id), or the complaint summary" },
      collector_id: { type: "string", description: "Which collector (C1, C2…)" },
      read_notice: { type: "string", description: "Exhibit id of a collector's first letter (validation notice) to read: collector, creditor, itemization, dispute-by date, and whether it adds up" },
      received_on: { type: "string", description: "YYYY-MM-DD the letter arrived, with read_notice" },
      accept: { type: "boolean", description: "With read_notice: add what was read to the collectors (otherwise it's only shown for review)" } } },
    edits: true,
    guide: "debt_collectors tracks collectors before a lawsuit: dispute window, call log with FDCPA flags, and dispute or stop letters.",
    run: async (args, ctx) => {
      const D = DebtCollectors, steps = [];
      if (args.read_notice) {
        const ex = (CaseDocs.exhibits(caseData) || []).find(x => x.id === args.read_notice);
        if (!ex) return ctx.fail(`No exhibit ${args.read_notice}.`);
        const r = await readValidationNotice(ex, { outside: ctx.inPool });
        if (r.error) return ctx.fail(r.error);
        if (!args.accept) return { result: { read: ValidationNotice.show ? Object.fromEntries(Object.entries(r.reading.fields).map(([k, v]) => [ValidationNotice.LABELS[k] || k, ValidationNotice.show(k, v)])) : r.reading.fields, quotes: r.reading.quotes, check: r.check, note: "Shown for review in Debt collector letters. Call again with accept: true to add it." }, step: { text: `Read the collection letter ${ex.id}` } };
        const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
        const c = confirmValidationNotice({ receivedOn: args.received_on || "" });
        if (c.error) return ctx.fail(c.error);
        steps.push(`${c.added ? "Added" : "Updated"} ${c.collector.name} from ${ex.id}`);
      }
      if (args.add_collector || args.update_collector || args.add_contact || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.add_collector) { const r = D.addCollector(caseData, args.add_collector); if (r.error) return ctx.fail(r.error); steps.push(`Added ${r.collector.name}`); }
      if (args.update_collector) { const { id, ...f } = args.update_collector; const r = D.updateCollector(caseData, id, f); if (r.error) return ctx.fail(r.error); steps.push(`Updated ${r.collector.name}`); }
      if (args.add_contact) { const r = D.addContact(caseData, args.add_contact); if (r.error) return ctx.fail(r.error); steps.push(`Logged ${D.HOW[r.contact.how].toLowerCase()} on ${r.contact.at.replace("T", " ")}`); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftDebtCollectorDoc(args.draft, args.collector_id || ""); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { ...D.read(caseData), flags: D.flags(caseData), warnings: D.warnings(caseData), drafted }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
