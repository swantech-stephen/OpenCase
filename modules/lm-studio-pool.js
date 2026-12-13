// Shared module: LmStudioPool
// Several computers running LM Studio, used together: AI settings lists the main LM Studio address and any number
// of extra servers, each with how many requests it takes at once. Each request goes to the least busy server that
// has room, and a server that doesn't answer is skipped for a while (its requests go to the others). Pure logic
// (no DOM): the browser reaches it as window.LmStudioPool (lm-studio-fetch.js sends the requests), and server.js
// and tests via require().
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.LmStudioPool = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const isNode = typeof module === "object" && module.exports;
  const providers = () => (isNode ? require("./ai-providers") : self.AIProviders);

  const MAX_SERVERS = 12;
  const MAX_AT_ONCE = 32;
  const DEFAULT_AT_ONCE = 3;
  const DOWN_MS = 60000;   // how long a server that didn't answer is skipped

  const str = v => (v == null ? "" : String(v));
  const atOnce = v => { const n = parseInt(v, 10); return n >= 1 ? Math.min(n, MAX_AT_ONCE) : DEFAULT_AT_ONCE; };

  /** AI settings' LM Studio entry cleaned for saving: { baseUrl, model, parallel, servers: [{ baseUrl, parallel }] }. */
  function clean(src) {
    const out = {};
    if (typeof (src && src.model) === "string") out.model = src.model.trim().slice(0, 200);
    if (typeof (src && src.baseUrl) === "string") out.baseUrl = src.baseUrl.trim().slice(0, 500);
    if (src && src.parallel !== undefined && src.parallel !== "") out.parallel = atOnce(src.parallel);
    const extra = Array.isArray(src && src.servers) ? src.servers : [];
    out.servers = extra.filter(s => s && str(s.baseUrl).trim()).slice(0, MAX_SERVERS)
      .map(s => ({ baseUrl: str(s.baseUrl).trim().slice(0, 500), parallel: atOnce(s.parallel) }));
    return out;
  }

  /**
   * Every server to use, main first: [{ base, parallel }], base as ".../v1". With no extra servers there is just
   * the main one, with no limit of its own (AI settings' "at the same time" limits the work, as before).
   */
  function servers(config) {
    const c = config || {};
    const P = providers();
    const extra = Array.isArray(c.servers) ? c.servers : [];
    const out = [{ base: P.lmStudioBase(c.baseUrl), parallel: extra.length ? atOnce(c.parallel) : Infinity }];
    extra.forEach(s => {
      const base = P.lmStudioBase(s.baseUrl);
      if (str(s.baseUrl).trim() && !out.some(o => o.base === base)) out.push({ base, parallel: atOnce(s.parallel) });
    });
    return out;
  }

  /** How many requests the servers take at once together (Infinity with a single server). */
  function capacity(list, { now = Date.now(), state } = {}) {
    return list.reduce((n, s, i) => n + (state && state.downUntil[i] > now ? 0 : s.parallel), 0);
  }

  /** A fresh record of what each server is doing. */
  function createState(list) {
    return { inFlight: list.map(() => 0), downUntil: list.map(() => 0) };
  }

  /**
   * The server to send the next request to: the least busy (for its size) that has room and isn't skipped,
   * the main one first on a tie. -1 when every server is full; `skip` lists servers already tried for it.
   */
  function pick(list, state, { now = Date.now(), skip = [] } = {}) {
    let best = -1;
    let bestLoad = Infinity;
    list.forEach((s, i) => {
      if (skip.includes(i) || state.downUntil[i] > now || state.inFlight[i] >= s.parallel) return;
      const load = s.parallel === Infinity ? state.inFlight[i] : state.inFlight[i] / s.parallel;
      if (load < bestLoad) { best = i; bestLoad = load; }
    });
    return best;
  }

  /** True when every server not yet tried is skipped for not answering, so waiting won't help. */
  function allDown(list, state, { now = Date.now(), skip = [] } = {}) {
    return list.every((s, i) => skip.includes(i) || state.downUntil[i] > now);
  }

  function markDown(state, i, { now = Date.now(), ms = DOWN_MS } = {}) { state.downUntil[i] = now + ms; }

  /** Whether an answer means the server itself is the trouble (try another), not the request. */
  const serverTrouble = status => status === 404 || status === 408 || status === 429 || status >= 500;

  return { MAX_SERVERS, MAX_AT_ONCE, DEFAULT_AT_ONCE, DOWN_MS, clean, servers, capacity, createState, pick, allDown, markDown, serverTrouble };
});
