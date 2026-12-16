// Function Module: search by meaning (issue #450)
// The browser side of MeaningIndex (meaning-index.js). An embedding model loaded in LM Studio (AI settings → Search
// by meaning) turns each passage of the case's documents into a vector; the vectors are kept in IndexedDB beside
// the case, and only passages whose text is new or changed are sent again. A question is turned into a vector the
// same way and the closest passages come back with their page citations. Used by the search box (By meaning), the
// agents' search_meaning tool and Find response. With no embedding model set, everything falls back to word search.

const MEANING_BATCH = 16;           // passages per embeddings request
const MEANING_SAVE_EVERY = 8;       // batches between saves while indexing

window.meaningState = window.meaningState || { index: null, key: "", build: null, progress: null, listeners: new Set() };

/** The embedding model chosen in AI settings, or "" when search by meaning is off. */
window.meaningModel = function meaningModel() {
  const c = (window.aiSettings && aiSettings.config && aiSettings.config.lmstudio) || {};
  return String(c.embedModel || "").trim();
};

window.meaningAvailable = function meaningAvailable() {
  return !!meaningModel();
};

const meaningStoreKey = () => `${typeof caseStorageKey === "string" && caseStorageKey ? caseStorageKey : "opencase:case:local"}:meaning`;

/** The case's index for the current embedding model, loaded from IndexedDB once. */
window.loadMeaningIndex = async function loadMeaningIndex() {
  const st = window.meaningState;
  const key = meaningStoreKey();
  const model = meaningModel();
  if (st.index && st.key === key && st.index.model === model) return st.index;
  let stored = null;
  try { stored = typeof idbKeyval !== "undefined" ? await idbKeyval.get(key) : null; } catch { stored = null; }
  st.index = MeaningIndex.forModel(stored, model);
  st.key = key;
  return st.index;
};

async function saveMeaningIndex() {
  const st = window.meaningState;
  if (!st.index || typeof idbKeyval === "undefined") return;
  try { await idbKeyval.set(st.key, st.index); } catch { /* storage full: the index lives in memory this session */ }
}

/** Vectors for a list of texts from the embedding model, in order. */
window.embedTexts = async function embedTexts(texts, { signal = null } = {}) {
  const model = meaningModel();
  if (!model) throw new Error("Pick an embedding model in AI settings → Search by meaning.");
  const started = Date.now();
  let res;
  try {
    res = await lmStudioFetch("/embeddings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model, input: texts }),
      ...(signal ? { signal } : {})
    });
  } catch (err) {
    if (signal && signal.aborted) throw err;
    throw new Error("Couldn't reach LM Studio for search by meaning. Check that its server is running with the embedding model loaded.");
  }
  const text = await res.text();
  if (!res.ok) throw new Error(`The embedding model returned HTTP ${res.status}: ${text.slice(0, 200)}`);
  let data;
  try { data = JSON.parse(text); } catch { throw new Error("The embedding model's reply couldn't be read."); }
  const rows = Array.isArray(data && data.data) ? data.data.slice().sort((a, b) => (a.index || 0) - (b.index || 0)) : [];
  if (rows.length !== texts.length) throw new Error(`The embedding model returned ${rows.length} vectors for ${texts.length} passages.`);
  if (typeof recordAiUsage === "function") {
    recordAiUsage({ title: "Search by meaning", provider: "lmstudio", model, messages: [], reply: "", usage: data.usage ? { in: data.usage.prompt_tokens || data.usage.total_tokens || 0, out: 0 } : undefined, ms: Date.now() - started });
  }
  return rows.map(r => Float32Array.from(r.embedding || []));
};

function meaningNotify() {
  const st = window.meaningState;
  st.listeners.forEach(fn => { try { fn(st.progress); } catch { /* a closed panel */ } });
  renderMeaningProgress();
}

/** Calls fn(progress) whenever indexing moves on; returns a function that stops listening. */
window.onMeaningProgress = function onMeaningProgress(fn) {
  window.meaningState.listeners.add(fn);
  return () => window.meaningState.listeners.delete(fn);
};

/**
 * Brings the index up to date: vectors for new or changed passages, none kept for text that's gone. Runs once at a
 * time (a second call joins the running one). Resolves with MeaningIndex.status(). Stop with stopMeaningIndex().
 */
window.updateMeaningIndex = function updateMeaningIndex() {
  const st = window.meaningState;
  if (st.build) return st.build.promise;
  const controller = new AbortController();
  const promise = (async () => {
    const index = await loadMeaningIndex();
    const list = MeaningIndex.passages(window.caseData);
    const { todo, drop, indexed, total } = MeaningIndex.plan(list, index);
    MeaningIndex.apply(index, [], drop);
    st.progress = { done: indexed, total, running: todo.length > 0, error: "" };
    meaningNotify();
    let batches = 0;
    try {
      for (let i = 0; i < todo.length; i += MEANING_BATCH) {
        if (controller.signal.aborted) break;
        const batch = todo.slice(i, i + MEANING_BATCH);
        const vectors = await embedTexts(batch.map(p => p.text), { signal: controller.signal });
        MeaningIndex.apply(index, batch.map((p, k) => ({ hash: p.hash, vector: vectors[k] })));
        st.progress = { ...st.progress, done: Math.min(total, st.progress.done + batch.length) };
        meaningNotify();
        if (++batches % MEANING_SAVE_EVERY === 0) await saveMeaningIndex();
        // Let the page breathe between batches, so typing and scrolling stay smooth
        await new Promise(r => setTimeout(r, 0));
      }
    } catch (err) {
      if (!controller.signal.aborted) st.progress = { ...st.progress, error: err.message || String(err) };
    } finally {
      await saveMeaningIndex();
      st.progress = { ...st.progress, running: false, stopped: controller.signal.aborted };
      st.build = null;
      meaningNotify();
    }
    return MeaningIndex.status(index, MeaningIndex.passages(window.caseData));
  })();
  st.build = { promise, controller };
  return promise;
};

window.stopMeaningIndex = function stopMeaningIndex() {
  const b = window.meaningState.build;
  if (b) b.controller.abort();
};

/** { indexed, total, missing, model } for the open case, or null when search by meaning is off. */
window.meaningStatus = async function meaningStatus() {
  if (!meaningAvailable()) return null;
  return MeaningIndex.status(await loadMeaningIndex(), MeaningIndex.passages(window.caseData));
};

/**
 * The passages closest in meaning to `query`: { hits: [{ page, ref, kind, index, pageNumber, line, score }],
 * missing, note }. Pages not indexed yet are left out, and indexing them starts in the background.
 * `ref` keeps to one document. Throws when search by meaning is off or the model can't be reached.
 */
window.meaningSearch = async function meaningSearch(query, { ref = "", max = MeaningIndex.MAX_HITS, signal = null } = {}) {
  const q = String(query || "").trim();
  if (!q) return { hits: [], missing: 0, note: "Give a question or a description of what you're looking for." };
  if (!meaningAvailable()) throw new Error("Search by meaning is off: pick an embedding model in AI settings.");
  const index = await loadMeaningIndex();
  const list = MeaningIndex.passages(window.caseData);
  const { todo } = MeaningIndex.plan(list, index);
  if (todo.length) updateMeaningIndex();
  const [vector] = await embedTexts([q], { signal });
  const hits = MeaningIndex.search(index, list, vector, { query: q, max, ref });
  const missing = todo.length;
  return {
    hits,
    missing,
    note: missing ? `${missing} passages aren't indexed yet; they're being indexed now. Search again in a moment, or use find_in_documents for exact words.` : (hits.length ? "" : "Nothing close in meaning. Try other words, or find_in_documents for exact words.")
  };
};

/** Opens the page a meaning hit points at. */
window.openMeaningHit = function openMeaningHit(hit) {
  if (!hit || typeof openPageViewer !== "function") return;
  openPageViewer(hit.kind, hit.index || 0, Math.max(0, (hit.pageNumber || 1) - 1));
};

/** The small bar at the top of the page while pages are being indexed, with a Stop button. */
window.renderMeaningProgress = function renderMeaningProgress() {
  const p = window.meaningState.progress;
  let bar = document.getElementById("meaningProgress");
  if (!p || (!p.running && !p.error)) { if (bar) bar.remove(); return; }
  if (!bar) {
    bar = document.createElement("div");
    bar.id = "meaningProgress";
    bar.className = "meaning-progress";
    bar.setAttribute("role", "status");
    bar.setAttribute("aria-live", "polite");
    const text = document.createElement("span");
    text.className = "meaning-progress-text";
    const meter = document.createElement("progress");
    meter.className = "meaning-progress-meter";
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn btn-small meaning-progress-btn";
    btn.addEventListener("click", () => {
      if (window.meaningState.build) stopMeaningIndex();
      else { window.meaningState.progress = null; renderMeaningProgress(); }
    });
    bar.append(text, meter, btn);
    document.body.appendChild(bar);
  }
  const [text, meter, btn] = bar.children;
  if (p.error) {
    text.textContent = `Search by meaning: ${p.error}`;
    meter.hidden = true;
    btn.textContent = "Dismiss";
  } else {
    text.textContent = `Indexing pages for search by meaning: ${p.done} of ${p.total}`;
    meter.hidden = false;
    meter.max = p.total || 1;
    meter.value = p.done;
    btn.textContent = "Stop";
  }
};
