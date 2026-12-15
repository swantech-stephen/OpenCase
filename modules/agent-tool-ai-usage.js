// Agent tool: ai_usage (issue #366). Reads the AI usage meter, the same totals AI settings → Usage and cost shows.
AgentTools.register({
  name: "ai_usage",
  description: "Read how much AI has been used this month (calls, tokens and estimated cost by feature and model), or estimate what a number of calls of a feature would cost.",
  parameters: {
    type: "object",
    properties: {
      estimate_feature: { type: "string", description: "Optional: a feature name (as in the totals) to estimate" },
      calls: { type: "integer", description: "With estimate_feature: how many calls" }
    }
  },
  edits: false,
  guide: "ai_usage: this month's AI calls, tokens and cost; or an estimate for N calls of a feature.",
  run: async (args) => {
    const prices = aiUsagePrices();
    const t = AiUsage.summary(aiUsageState(), prices);
    const result = {
      month: t.month, calls: t.calls, tokensIn: t.inTok, tokensOut: t.outTok, cost: AiUsage.money(t.cost) || "$0.00",
      callsWithoutPrice: t.unpriced, cap: aiUsageCap() ? AiUsage.money(aiUsageCap()) : "none",
      byFeature: t.rows.slice(0, 20).map(r => ({ feature: r.feature, model: r.model || r.provider, calls: r.calls, cost: r.cost == null ? "no price" : AiUsage.money(r.cost) }))
    };
    if (args && args.estimate_feature) {
      const e = AiUsage.estimate(aiUsageState(), prices, { feature: args.estimate_feature, calls: Math.max(1, args.calls || 1), provider: aiSettings.provider, model: activeAiModel() });
      result.estimate = { ...e, cost: e.cost == null ? "no price set" : AiUsage.money(e.cost) };
    }
    return { result, step: `Read AI usage: ${t.calls} calls this month` };
  }
});
