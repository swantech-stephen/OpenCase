// Agent tool for a towed car (#838), the same as Towed car in the menu
(function () {
  AgentTools.register({
    name: "towed_car",
    description: "Towed car or vehicle impound: my car got towed from a parking lot, apartment complex or the street. Records when and where, the tow company, who ordered it, signs, tow, storage and release fees; counts storage days and the total; explains getting it back, hearings and lien sales; drafts a request for the itemized bill and tow authorization, a dispute letter, a complaint to the regulator, a small claims outline and a checklist.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ state: GA|FL|TX|CA|NC|US, towedOn, location, company, plate, orderedBy: property|police|repo|unsure, signs: yes|no|unsure, towFee, storagePerDay, releaseFee, otherFees (dollars), hearingDays, lienDays, billAskedOn, retrievedOn, paidOn, disputeOn, complaintOn }" },
      draft: { type: "string", enum: ["bill", "dispute", "complaint", "small", "checklist"], description: "Draft the bill request, dispute letter, complaint, small claims outline or checklist" } } },
    edits: true,
    guide: "towed_car handles a towed or impounded car: storage total, getting it back, disputing the charges.",
    run: async (args, ctx) => {
      const T = TowedCar, steps = [];
      if (args.set || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) {
        const f = { ...args.set };
        ["towFee", "storagePerDay", "releaseFee", "otherFees"].forEach(k => { if (typeof f[k] === "number") f[k] = String(f[k]); });
        const r = T.set(caseData, f); if (r.error) return ctx.fail(r.error); saveCaseState(); steps.push("Updated the tow");
      }
      let drafted = null;
      if (args.draft) { const r = draftTowDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { tow: T.read(caseData), totals: T.totals(caseData), dates: T.dates(caseData), warnings: T.warnings(caseData), drafted }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
