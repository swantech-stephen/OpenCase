// Shared logic: model profiles (issue #574). How much one request may hold depends on the model's context
// window: a 4B model loaded with 8,192 tokens can't take the 16 tools and 14,000-character tool results a cloud
// model can. profile(tokens) sizes a request from the window: how many tools are offered, how long one tool
// result may be, and how big the case summary is (AgentContext.caseBudget). The window comes from LM Studio
// (model-context.js) or from the size the person types in AI settings, which wins (a cloud model, or an LM
// Studio that doesn't report it). An unknown window keeps the usual sizes. A tools limit the person set
// themselves in AI settings is kept as they set it.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ModelProfile = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const CHARS_PER_TOKEN = 3.2;
  const USUAL = { tools: 16, resultChars: 14000 };
  const MIN_TOOLS = 6;
  const MIN_RESULT = 2500;
  const MIN_TOKENS = 1024;
  const MAX_TOKENS = 2000000;
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

  /** A typed size: a whole number of tokens in range, or 0 ("read it from the model") */
  function cleanTokens(v) {
    const n = Math.floor(Number(String(v == null ? "" : v).replace(/[,\s_]/g, "")));
    return Number.isFinite(n) && n >= MIN_TOKENS && n <= MAX_TOKENS ? n : 0;
  }

  function sizeOf(tokens) {
    if (!tokens) return "unknown";
    if (tokens <= 8192) return "small";
    if (tokens <= 32768) return "medium";
    return "large";
  }

  /**
   * The profile for a window of `tokens` (0 when unknown); `override` is the size the person typed, which wins.
   * Returns { tokens, source, size, tools, resultChars }.
   */
  function profile(tokens, { override = 0 } = {}) {
    const typed = cleanTokens(override);
    const t = typed || (Number(tokens) > 0 ? Math.floor(Number(tokens)) : 0);
    const source = typed ? "typed" : t ? "model" : "unknown";
    if (!t) return { tokens: 0, source, size: "unknown", ...USUAL };
    const chars = t * CHARS_PER_TOKEN;
    return {
      tokens: t, source, size: sizeOf(t),
      // About one tool per thousand tokens: 4k → 6, 8k → 8, 16k and up → 16
      tools: clamp(Math.round(t / 1024), MIN_TOOLS, USUAL.tools),
      // One tool result may take a fifth of the window, in steps of 500 characters
      resultChars: clamp(Math.floor((chars * 0.2) / 500) * 500, MIN_RESULT, USUAL.resultChars)
    };
  }

  /**
   * Tools to offer: the person's own setting when they changed it from the usual, otherwise the profile's
   * (never more than the usual).
   */
  function toolsFor(limit, usualLimit, prof) {
    if (limit !== usualLimit) return limit;
    return Math.min(usualLimit, prof && prof.tools ? prof.tools : usualLimit);
  }

  /** One line for AI settings */
  function describe(prof) {
    if (!prof || !prof.tokens) return "The model's context size isn't known, so requests use the usual sizes. Type it below if you know it.";
    const where = prof.source === "typed" ? "as you set it" : "as the model reports it";
    return `Context ${prof.tokens.toLocaleString("en-US")} tokens (${prof.size}, ${where}): each request offers up to ${prof.tools} tools, and a tool's result is cut at ${prof.resultChars.toLocaleString("en-US")} characters.`;
  }

  return { USUAL, CHARS_PER_TOKEN, cleanTokens, sizeOf, profile, toolsFor, describe };
});
