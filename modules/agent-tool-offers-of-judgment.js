// Agent tools for offers of judgment (#504), the same as the Offers of judgment window.
(function () {
  const ojLaw = () => offerOfJudgmentLaw();
  const ojToday = () => DiscoveryResponse.todayIso();
  const view = o => {
    const d = OffersOfJudgment.deadline(o, ojLaw());
    const c = OffersOfJudgment.comparison(caseData, o, null, ojLaw());
    return { id: o.id, from: o.from, amount: OffersOfJudgment.money(o.amount), served_on: o.madeOn, status: o.status, last_day_to_accept: d.date, deadline_rule: d.text, comparison: c.applies == null ? c.why : { applies: c.applies, why: c.why, since: c.since, ours: c.ours } };
  };
  AgentTools.register({
    name: "list_offers_of_judgment",
    description: "Reads the offers of judgment (Rule 68 / O.C.G.A. § 9-11-68) made and received: amounts, the last day to accept, status, and once there's a result, whether the rule could shift costs or fees. Numbers, not advice.",
    parameters: { type: "object", properties: {} },
    edits: false,
    guide: "list_offers_of_judgment shows formal offers of judgment, the deadline to accept each, and what the rule could shift.",
    run: async () => { OffersOfJudgment.refresh(caseData, ojLaw(), ojToday()); const r = OffersOfJudgment.ruleOf(ojLaw()); return { result: { rule: r ? { cite: r.cite, days: r.days, shift: r.shift } : null, offers: OffersOfJudgment.list(caseData).map(view), result: caseData.offerResult || null } }; }
  });
  AgentTools.register({
    name: "log_offer_of_judgment",
    description: "Logs an offer of judgment made or received (puts the last day to accept on the calendar) or updates one's status, and can draft the offer or a notice of acceptance, like the Offers of judgment window. Never accepts or sends anything.",
    parameters: { type: "object", properties: {
      id: { type: "string", description: "To update an offer" }, from: { type: "string", enum: ["us", "them"] },
      madeOn: { type: "string", description: "YYYY-MM-DD served" }, servedBy: { type: "string", enum: Object.keys(OffersOfJudgment.SERVED) },
      amount: { type: "string" }, includesCosts: { type: "boolean" }, terms: { type: "string" },
      status: { type: "string", enum: Object.keys(OffersOfJudgment.STATUSES) }, decidedOn: { type: "string" },
      draft: { type: "string", enum: ["offer", "acceptance"] } } },
    edits: true,
    guide: "log_offer_of_judgment records a formal offer of judgment and its deadline, and can draft the offer or an acceptance for the person to review.",
    run: async (args, ctx) => {
      { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      const { id, draft, ...fields } = args;
      const out = saveOfferOfJudgment(fields, id || null);
      if (out.error) return ctx.fail(out.error);
      let drafted = null;
      if (draft) { drafted = draftOfferOfJudgment(out.offer.id, draft); document.getElementById("pleadingModal")?.close?.(); }
      return { result: { ok: true, offer: view(out.offer), drafted: drafted ? drafted.title : null }, step: { text: `Offer of judgment ${out.offer.id}${drafted ? `, drafted ${drafted.title}` : ""}` } };
    }
  });
})();
