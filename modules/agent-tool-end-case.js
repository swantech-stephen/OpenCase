// Agent tools for ending the case (#503), the same as the End the case window.
(function () {
  AgentTools.register({
    name: "end_case_status",
    rules: ["US", "GA"],
    description: "Reads how the case can end (voluntary dismissal by notice, stipulation of dismissal, or a motion), with the rule, plus the settlement close-out checklist (agreement signed, payment, release, dismissal filed) and whether the case is closed.",
    parameters: { type: "object", properties: {} },
    edits: false,
    guide: "end_case_status lists the ways to end or dismiss the case and the settlement close-out checklist.",
    run: async () => {
      const c = EndCase.state(caseData);
      return { result: { options: EndCase.options(PartySide.ourSide(caseData.partyRole), endCaseLaw()), checklist: EndCase.checklist(caseData).map(i => ({ key: i.key, label: i.label, done: i.done, due: i.due })),
        closedOn: c.closedOn || null, outcome: c.outcome || null } };
    }
  });
  AgentTools.register({
    name: "draft_dismissal",
    rules: ["US", "GA"],
    description: "Drafts a notice of voluntary dismissal, a stipulation of dismissal or a motion for voluntary dismissal, with or without prejudice, for the whole case or named claims or parties. It is a draft to review; nothing is filed.",
    parameters: { type: "object", properties: {
      kind: { type: "string", enum: Object.keys(EndCase.KINDS) },
      prejudice: { type: "string", enum: ["without", "with"] },
      claims: { type: "array", items: { type: "string" }, description: "Only these claims; leave out for the whole case" },
      parties: { type: "array", items: { type: "string" }, description: "Only the claims against these parties" },
      fees: { type: "string", enum: ["own", ""], description: "own: each side pays its own costs and fees" } },
      required: ["kind"] },
    edits: true,
    subagents: false,
    guide: "draft_dismissal drafts a dismissal paper for the person to review and file.",
    run: async (args, ctx) => {
      { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      const d = draftDismissal(args);
      return { result: { ok: true, draft: d.title, id: d.id }, step: { text: `Drafted ${d.title}` } };
    }
  });
  AgentTools.register({
    name: "update_case_close_out",
    rules: ["US", "GA"],
    description: "Updates the settlement close-out checklist (tick agreement, payment, release, dismissal, order, copies; set the payment and dismissal due dates), or closes the case with a date and outcome, which sets aside the hearings and deadlines after it.",
    parameters: { type: "object", properties: {
      checked: { type: "object", description: "Checklist key → true (done today), a YYYY-MM-DD date, or false", properties: Object.fromEntries(EndCase.CHECKLIST.map(i => [i.key, { type: ["boolean", "string"] }])) },
      paymentDue: { type: "string", description: "YYYY-MM-DD" }, dismissalDue: { type: "string", description: "YYYY-MM-DD" },
      close: { type: "boolean", description: "Mark the case closed" }, closedOn: { type: "string", description: "YYYY-MM-DD" },
      outcome: { type: "string", enum: Object.keys(EndCase.OUTCOMES) } } },
    edits: true,
    guide: "update_case_close_out ticks the settlement close-out checklist, sets its due dates, or closes the case.",
    run: async (args, ctx) => {
      { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      const fields = {};
      for (const k of ["checked", "paymentDue", "dismissalDue"]) if (args[k] != null) fields[k] = args[k];
      if (Object.keys(fields).length) updateCaseCloseOut(fields);
      if (args.close) {
        const out = await closeTheCase({ date: args.closedOn, outcome: args.outcome });
        if (out.error) return ctx.fail(out.error);
        return { result: { ok: true, closed: true, setAside: out.setAside }, step: { text: "Closed the case" } };
      }
      return { result: { ok: true, checklist: EndCase.checklist(caseData).map(i => ({ key: i.key, done: i.done, due: i.due })) }, step: { text: "Updated the close-out checklist" } };
    }
  });
})();
