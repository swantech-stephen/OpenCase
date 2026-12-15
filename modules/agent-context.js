// Keeps an agent run inside the model's context, which matters most for a small self-hosted model.
// A run's conversation grows with every tool result; once it passes the context the model was loaded with, the
// server either refuses the request or silently drops the oldest part (the instructions). fit() shortens the
// OLD tool results first (the model already used them, and can call the tool again), then old assistant text,
// and never touches the instructions, the user's request or the newest messages. Pure: shared with Node tests.
//
//   AgentContext.budget(contextTokens, tools) -> characters the conversation may use, or 0 for "no limit known"
//   AgentContext.fit(thread, budgetChars) -> { thread, shortened }
//   AgentContext.isOverflow(err) / tokensFromModels(json, modelId) / size(thread)
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.AgentContext = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v));
  const CHARS_PER_TOKEN = 3.2;   // on the safe side for English with JSON in it
  const REPLY_TOKENS = 1200;     // room left for the model's own reply
  const KEEP_RECENT = 4;         // newest messages never shortened
  const STUB = 280;              // characters of an old result that stay
  const MIN_BUDGET = 6000;

  const sizeOf = m => str(m && m.content).length + (m && m.tool_calls ? JSON.stringify(m.tool_calls).length : 0) + 12;
  const size = thread => (Array.isArray(thread) ? thread : []).reduce((n, m) => n + sizeOf(m), 0);

  /** Characters the conversation may take, given the model's context in tokens and the tools sent with it */
  function budget(contextTokens, tools) {
    const t = Number(contextTokens);
    if (!(t > 0) || !Number.isFinite(t)) return 0;
    const toolChars = Array.isArray(tools) && tools.length ? JSON.stringify(tools).length : 0;
    return Math.max(MIN_BUDGET, Math.floor((t - REPLY_TOKENS) * CHARS_PER_TOKEN) - toolChars);
  }

  /**
   * Characters the case summary (the lists in the instructions) may take: about a third of a small model's
   * context, and the usual size when the context is large or unknown.
   */
  function caseBudget(contextTokens, usual = 40000) {
    const t = Number(contextTokens);
    if (!(t > 0) || !Number.isFinite(t)) return usual;
    return Math.max(3000, Math.min(usual, Math.floor(t * CHARS_PER_TOKEN * 0.3)));
  }

  const shortNote = name => ` … [the rest of this earlier ${name ? `${name} ` : ""}result was dropped to save room; call the tool again if you need it]`;

  /**
   * The thread cut to fit `budgetChars`, as a new array (the run keeps its full thread). Order of cuts: old tool
   * results (oldest first), then old assistant text, then the middle of an over-long first message.
   */
  function fit(thread, budgetChars) {
    const list = Array.isArray(thread) ? thread : [];
    const max = Number(budgetChars);
    if (!(max > 0) || size(list) <= max) return { thread: list, shortened: 0 };
    const out = list.map(m => ({ ...m }));
    let total = size(out);
    let shortened = 0;
    const lastUser = out.map(m => m.role).lastIndexOf("user");
    const protectedFrom = Math.max(0, out.length - KEEP_RECENT);
    const cut = (i, keep, note) => {
      const m = out[i];
      const text = str(m.content);
      if (text.length <= keep + note.length + 40) return;
      m.content = text.slice(0, keep) + note;
      total -= text.length - m.content.length;
      shortened++;
    };
    for (let i = 0; i < protectedFrom && total > max; i++) {
      if (out[i].role === "tool") cut(i, STUB, shortNote(str(out[i].name)));
    }
    for (let i = 0; i < protectedFrom && total > max; i++) {
      if (out[i].role === "assistant" && i !== lastUser) cut(i, STUB, " … [shortened]");
    }
    const newest = share => {
      for (let i = protectedFrom; i < out.length && total > max; i++) {
        if (out[i].role === "tool") cut(i, Math.max(STUB, Math.floor(max * share)), shortNote(str(out[i].name)));
      }
    };
    // Still too big: the newest results give way a little (what the model just read matters most)…
    newest(0.35);
    // …then the middle of a huge system or first message (a very large case summary)…
    for (let i = 0; i < out.length && total > max; i++) {
      if (out[i].role !== "system" && i !== lastUser) continue;
      const text = str(out[i].content);
      const room = Math.max(2000, text.length - (total - max) - 80);
      if (room >= text.length) continue;
      const head = Math.floor(room * 0.7);
      out[i].content = `${text.slice(0, head)}\n[… part left out to fit the model's context …]\n${text.slice(text.length - (room - head))}`;
      total -= text.length - out[i].content.length;
      shortened++;
    }
    // …and last, the newest results again, harder
    newest(0.12);
    return { thread: out, shortened };
  }

  /** True when an AI error says the request was bigger than the model's context */
  function isOverflow(err) {
    const text = `${str(err && err.message)} ${str(err && err.body)}`;
    return /context (length|window|size|overflow)|context overflows|tokens to keep|maximum context|too many tokens|exceeds? the (model'?s? )?(context|token)|n_ctx|prompt is too long/i.test(text);
  }

  /** The context (in tokens) a model is loaded with, from LM Studio's /api/v0/models reply; 0 when it doesn't say */
  function tokensFromModels(json, modelId) {
    const list = Array.isArray(json && json.data) ? json.data : Array.isArray(json) ? json : [];
    const id = str(modelId);
    const m = list.find(x => x && x.id === id) || list.find(x => x && x.state === "loaded" && (!id || str(x.id).includes(id) || id.includes(str(x.id))));
    if (!m) return 0;
    // A model that isn't loaded yet has only its maximum; what it will be loaded with isn't known
    const n = Number(m.loaded_context_length || m.context_length || (m.state === "loaded" ? m.max_context_length : 0) || 0);
    return n > 0 && Number.isFinite(n) ? Math.floor(n) : 0;
  }

  return { CHARS_PER_TOKEN, REPLY_TOKENS, KEEP_RECENT, MIN_BUDGET, size, budget, caseBudget, fit, isOverflow, tokensFromModels };
});
