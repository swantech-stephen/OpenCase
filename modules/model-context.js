// Function Module: modelContextTokens — the context (in tokens) the chosen model is loaded with, read from LM
// Studio (its /api/v0/models lists loaded_context_length). With several LM Studio servers, the smallest counts,
// since any of them may take the request. 0 when it can't be read (a cloud provider, an older LM Studio): the
// agent then only shortens its conversation when the model says the request was too big (AgentContext).
var modelContextCache = { at: 0, key: "", tokens: 0 };

window.modelContextTokens = async function modelContextTokens() {
  if (window.cloudProviderConfigured && window.cloudProviderConfigured()) return 0;
  const model = activeAiModel();
  const { list } = lmStudioServers();
  const key = `${model}|${list.map(s => s.base).join(",")}`;
  if (modelContextCache.key === key && Date.now() - modelContextCache.at < 60000) return modelContextCache.tokens;
  const found = await Promise.all(list.map(async s => {
    try {
      const res = await fetch(s.base.replace(/\/v1\/?$/, "") + "/api/v0/models", { signal: AbortSignal.timeout(2500) });
      if (!res.ok) return 0;
      return AgentContext.tokensFromModels(await res.json(), model);
    } catch { return 0; }
  }));
  const known = found.filter(n => n > 0);
  const tokens = known.length ? Math.min(...known) : 0;
  modelContextCache = { at: Date.now(), key, tokens };
  return tokens;
};
