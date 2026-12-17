// Agent tool for a utility shutoff (#831), the same as Utility shutoff in the menu
(function () {
  AgentTools.register({
    name: "utility_shutoff",
    description: "Utility shutoff or disconnection notice: the power, electric, gas or water company is going to cut off service (or already did) for an unpaid bill. Records the utility, account, past-due amount, notice and shutoff dates, who's in the household (medical condition, older adults, children), the payment plan, energy assistance (LIHEAP) and a commission complaint; counts the days left; explains medical certificates and weather rules; drafts a payment plan request, a medical certificate cover letter, a complaint to the state utility commission and a checklist.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ state: GA|FL|TX|CA|NC|US, utility, service: electric|gas|water|other, owner: regulated|municipal|coop|unsure, account, pastDue (dollars), noticeOn, shutoffOn, shutOffOn (already cut off), medical: yes|no, elderly: yes|no, children: yes|no, medicalCertOn, planAskedOn, planResult: offered|accepted|refused, assistanceOn, complaintOn }" },
      draft: { type: "string", enum: ["plan", "cert", "complaint", "checklist"], description: "Draft the payment plan request, the medical certificate cover letter, the commission complaint or the checklist" } } },
    edits: true,
    guide: "utility_shutoff handles a disconnection notice: days left, protections, plan, assistance and letters.",
    run: async (args, ctx) => {
      const U = UtilityShutoff, steps = [];
      if (args.set || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const f = typeof args.set.pastDue === "number" ? { ...args.set, pastDue: String(args.set.pastDue) } : args.set; const r = U.set(caseData, f); if (r.error) return ctx.fail(r.error); saveCaseState(); steps.push("Updated the shutoff"); }
      let drafted = null;
      if (args.draft) { const r = draftUtilityDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { shutoff: U.read(caseData), dates: U.dates(caseData), warnings: U.warnings(caseData), drafted }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
