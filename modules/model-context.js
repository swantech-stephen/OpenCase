// Function Module: modelContextTokens — the context (in tokens) the chosen model is loaded with, read from LM
// Studio (its /api/v0/models lists loaded_context_length). With several LM Studio servers, the smallest counts,
// since any of them may take the request. 0 when it can't be read (a cloud provider, an older LM Studio): the
// agent then only shortens its conversation when the model says the request was too big (AgentContext).
// A size typed in AI settings (#574) wins over what LM Studio reports, and is the only size a cloud model has.
var modelContextCache = { at: 0, key: "", tokens: 0 };
const MODEL_CONTEXT_KEY = "opencase-model-context";

window.modelContextOverride = function modelContextOverride() {
  try { return ModelProfile.cleanTokens(localStorage.getItem(MODEL_CONTEXT_KEY)); } catch { return 0; }
};

window.setModelContextOverride = function setModelContextOverride(value) {
  const n = ModelProfile.cleanTokens(value);
  try { if (n) localStorage.setItem(MODEL_CONTEXT_KEY, String(n)); else localStorage.removeItem(MODEL_CONTEXT_KEY); } catch {}
  return n;
};

/** The profile requests are sized from: { tokens, source, size, tools, resultChars } (model-profile.js) */
window.modelProfile = async function modelProfile() {
  let detected = 0;
  try { detected = await detectedModelContextTokens(); } catch { detected = 0; }
  return ModelProfile.profile(detected, { override: modelContextOverride() });
};

window.modelContextTokens = async function modelContextTokens() {
  return modelContextOverride() || detectedModelContextTokens();
};

/** What LM Studio says the chosen model is loaded with (0 for a cloud provider or when it doesn't say) */
window.detectedModelContextTokens = async function detectedModelContextTokens() {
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

/**
 * `messages` cut to fit the loaded model's context (LM Studio reports it; a cloud model or an unknown size is
 * left alone). `factor` < 1 asks for a smaller request, used once after the model refuses one as too big.
 * Returns { messages, shortened, budget }.
 */
window.fitToModel = async function fitToModel(messages, { tools = null, extra = null, factor = 1 } = {}) {
  let tokens = 0;
  try { tokens = window.modelContextTokens ? await modelContextTokens() : 0; } catch { tokens = 0; }
  if (!tokens) return { messages, shortened: 0, budget: 0 };
  const extraChars = extra ? JSON.stringify(extra).length : 0;
  const budget = Math.max(AgentContext.MIN_BUDGET, Math.floor(AgentContext.budget(tokens, tools) * factor) - extraChars);
  const { thread, shortened } = AgentContext.fit(messages, budget);
  return { messages: thread, shortened, budget };
};

/**
 * Runs `send(messages)` with `messages` fitted to the model; if the model still refuses the request as too
 * big, sends it once more at half the size. `note(text)` tells the AI log what was shortened.
 */
window.sendFitted = async function sendFitted(messages, send, { tools = null, extra = null, note = () => {} } = {}) {
  const once = async factor => {
    const fitted = await fitToModel(messages, { tools, extra, factor });
    if (fitted.shortened) note(`Shortened ${fitted.shortened} part${fitted.shortened === 1 ? "" : "s"} of the request to fit the model's context.`);
    return send(fitted.messages);
  };
  try {
    return await once(1);
  } catch (err) {
    if (!AgentContext.isOverflow(err) || AiRetry.isStop(err)) throw err;
    note("The model said the request was too big; sending a shorter one.");
    return once(0.5);
  }
};
