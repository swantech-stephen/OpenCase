// Keeps an agent run inside the model's context, which matters most for a small self-hosted model.
// A run's conversation grows with every tool result; once it passes the context the model was loaded with, the
// server either refuses the request or silently drops the oldest part (the instructions). fit() shortens the
// OLD tool results first (the model already used them, and can call the tool again), then old assistant text,
// and never touches the instructions, the user's request or the newest messages. Pure: shared with Node tests.
//
//   AgentContext.budget(contextTokens, tools) -> characters the conversation may use, or 0 for "no limit known"
//   AgentContext.fit(thread, budgetChars) -> { thread, shortened, folded }
// A long run's oldest steps (a tool call and its results) are folded into one "steps so far" note in the
// instructions when shortening alone isn't enough (#593): one line per step, so a small model still knows what it
// read and changed instead of reading it again.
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

  const FOLD_LINE = 220;          // characters of one folded step's line
  const FOLD_HEAD = "Earlier steps of this run, folded to fit the model's context (what each tool was called with, and the start of what it returned; call a tool again if you need the whole result):";

  /** One short line for a folded step: the tool, its arguments and the start of its result */
  function foldLine(call, result) {
    const fn = (call && call.function) || {};
    let args = fn.arguments;
    if (typeof args !== "string") args = JSON.stringify(args || {});
    const head = str(result && result.content).replace(/\s+/g, " ").trim();
    const line = `- ${str(fn.name) || "tool"} ${args === "{}" ? "" : `${args.replace(/\s+/g, " ")} `}→ ${head || "(no result)"}`;
    return line.length > FOLD_LINE ? `${line.slice(0, FOLD_LINE - 1)}…` : line;
  }

  /**
   * Folds the oldest tool steps (an assistant message with tool_calls and its tool results, as a unit, so the
   * pairs stay valid) into a note added to the system message, until the thread fits or no old step is left.
   * The newest KEEP_RECENT messages are never folded. Mutates `out`; returns the number of steps folded.
   */
  function fold(out, max, measure = sizeOf) {
    let total = out.reduce((n, m) => n + measure(m), 0);
    if (total <= max) return 0;
    const protectedFrom = Math.max(0, out.length - KEEP_RECENT);
    const lines = [];
    let i = out.findIndex(m => m.role === "assistant" && Array.isArray(m.tool_calls) && m.tool_calls.length);
    let start = i, end = i;
    while (i > -1 && i < protectedFrom && total > max) {
      const m = out[i];
      if (!(m.role === "assistant" && Array.isArray(m.tool_calls) && m.tool_calls.length)) break;
      let j = i + 1;
      while (j < out.length && out[j].role === "tool") j++;
      if (j > protectedFrom) break;
      const results = out.slice(i + 1, j);
      if (!lines.length) total += FOLD_HEAD.length + 2;
      for (const call of m.tool_calls) {
        const line = foldLine(call, results.find(r => r.tool_call_id === call.id) || results[m.tool_calls.indexOf(call)]);
        lines.push(line);
        total += line.length + 1;
      }
      total -= out.slice(i, j).reduce((n, x) => n + measure(x), 0);
      end = j;
      i = j;
      // Plain assistant text between steps goes with them
      while (i < protectedFrom && out[i].role === "assistant" && !(out[i].tool_calls && out[i].tool_calls.length)) { total -= measure(out[i]); i++; end = i; }
    }
    if (!lines.length) return 0;
    out.splice(start, end - start);
    const note = `\n\n${FOLD_HEAD}\n${lines.join("\n")}`;
    const sys = out.findIndex(m => m.role === "system");
    const at = sys > -1 ? sys : out.findIndex(m => m.role === "user");
    if (at > -1) out[at] = { ...out[at], content: str(out[at].content) + note };
    return lines.length;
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
    let shortened = 0;
    // Old results are cut to a stub below; when the stubs alone still wouldn't fit, the oldest steps are folded
    // into a note first, measured as they will be after the cut (#593)
    const recent = new Set(out.slice(Math.max(0, out.length - KEEP_RECENT)));
    const asStub = m => (m.role === "tool" && !recent.has(m) ? Math.min(str(m.content).length, STUB + 120) + 12 : sizeOf(m));
    const folded = out.reduce((n, m) => n + asStub(m), 0) > max ? fold(out, max, asStub) : 0;
    let total = size(out);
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
    return { thread: out, shortened, folded };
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

  return { CHARS_PER_TOKEN, REPLY_TOKENS, KEEP_RECENT, MIN_BUDGET, size, budget, caseBudget, fit, fold, foldLine, isOverflow, tokensFromModels };
});
