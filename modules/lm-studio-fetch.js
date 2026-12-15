// Function Module: lm-studio-fetch
// Sends every request to LM Studio, spread over the servers in AI settings (LmStudioPool, lm-studio-pool.js): each
// goes to the least busy server with room, waits when all are full, and moves to another server when one doesn't
// answer. With only the main server it is a plain fetch, as before.

window.lmStudioServerState = null;   // { key, list, state, waiters }
const lmWaiters = [];

/** AI settings' LM Studio entry (kept in this browser too, so the demo, which has no account, works). */
window.lmStudioConfig = function lmStudioConfig() {
  const saved = aiSettings.config && aiSettings.config.lmstudio;
  if (saved && (saved.baseUrl !== undefined || saved.servers)) {
    try { localStorage.setItem("opencase.lmStudioServers", JSON.stringify({ parallel: saved.parallel, servers: saved.servers || [] })); } catch { /* storage off */ }
    return saved;
  }
  let extra = {};
  try { extra = JSON.parse(localStorage.getItem("opencase.lmStudioServers") || "{}") || {}; } catch { /* none */ }
  return { baseUrl: (() => { try { return localStorage.getItem("opencase.lmStudioUrl") || ""; } catch { return ""; } })(), ...extra };
};

/** The servers and what each is doing, rebuilt when AI settings change them. */
window.lmStudioServers = function lmStudioServers() {
  const list = LmStudioPool.servers(lmStudioConfig());
  const key = JSON.stringify(list);
  if (!lmStudioServerState || lmStudioServerState.key !== key) {
    lmStudioServerState = { key, list, state: LmStudioPool.createState(list) };
  }
  return lmStudioServerState;
};

function lmWake() {
  while (lmWaiters.length) lmWaiters.shift()();
}

/**
 * fetch() for LM Studio: `path` is the part after /v1 ("/chat/completions"). Resolves with the response; its body,
 * when there is one, holds the server's place until it has been read to the end (or cancelled).
 */
window.lmStudioFetch = async function lmStudioFetch(path, init = {}) {
  const pool = lmStudioServers();
  const { list, state } = pool;
  if (list.length === 1) return fetch(list[0].base + path, init);
  const tried = [];
  let lastError = null;
  for (;;) {
    if (init.signal && init.signal.aborted) throw new DOMException("Aborted", "AbortError");
    const i = LmStudioPool.pick(list, state, { skip: tried });
    if (i < 0) {
      if (LmStudioPool.allDown(list, state, { skip: tried })) {
        // Every server was marked down by earlier requests, but this one hasn't tried any: try again the server
        // that went down first, rather than refusing every request for a minute after a brief outage.
        const untried = list.map((_, k) => k).filter(k => !tried.includes(k));
        if (!lastError && untried.length) {
          const k = untried.reduce((a, b) => (state.downUntil[b] < state.downUntil[a] ? b : a));
          state.downUntil[k] = 0;
          continue;
        }
        throw lastError || new TypeError(`Couldn't reach any LM Studio server (${list.map(s => s.base).join(", ")}).`);
      }
      // All busy: wait for one to finish (or for a skipped one to come back)
      await new Promise(resolve => { lmWaiters.push(resolve); setTimeout(resolve, 5000); });
      continue;
    }
    state.inFlight[i]++;
    let released = false;
    const release = () => { if (released) return; released = true; state.inFlight[i]--; lmWake(); };
    let res;
    try {
      res = await fetch(list[i].base + path, init);
    } catch (err) {
      release();
      if (err && err.name === "AbortError") throw err;
      LmStudioPool.markDown(state, i);
      tried.push(i);
      lastError = err;
      continue;
    }
    if (LmStudioPool.serverTrouble(res.status) && tried.length < list.length - 1) {
      // This server can't do it (model not loaded, overloaded, erroring): try another
      release();
      LmStudioPool.markDown(state, i, { ms: 15000 });
      tried.push(i);
      lastError = new Error(`LM Studio at ${list[i].base} answered with HTTP ${res.status}.`);
      continue;
    }
    if (!res.body) { release(); return res; }
    const reader = res.body.getReader();
    const body = new ReadableStream({
      async pull(controller) {
        try {
          const { done, value } = await reader.read();
          if (done) { release(); controller.close(); } else controller.enqueue(value);
        } catch (err) { release(); controller.error(err); }
      },
      cancel(reason) { release(); return reader.cancel(reason); }
    });
    return new Response(body, { status: res.status, statusText: res.statusText, headers: res.headers });
  }
};

/** Whether any LM Studio server answers (for the AI status chip). */
window.lmStudioReachable = async function lmStudioReachable() {
  const { list } = lmStudioServers();
  const tries = list.map(async s => {
    const res = await fetch(s.base + "/models", { signal: AbortSignal.timeout(2000) });
    if (!res.ok) throw new Error(String(res.status));
    return true;
  });
  try { return await Promise.any(tries); } catch { return false; }
};
