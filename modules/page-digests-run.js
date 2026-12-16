// Page digests (#546): writes a short digest of every page in the background, through the shared subagent pool, so
// agents browsing the documents pick the right page in one step. Logic in page-digests.js; Evidence → Page digests.
window.pageDigestState = window.pageDigestState || { running: null, stopping: false, progress: null, controllers: new Set() };
const PD_MODEL_KEY = "opencase.digestModel";

/** The model that writes digests (LM Studio), set on this computer; "" uses the chat model */
window.pageDigestModel = function pageDigestModel(value) {
  try {
    if (value !== undefined) localStorage.setItem(PD_MODEL_KEY, String(value || "").trim());
    return String(localStorage.getItem(PD_MODEL_KEY) || "");
  } catch { return ""; }
};

/**
 * Writes the digests still missing (a second call joins the running one). onProgress({ done, total, failed }).
 * outside: queued from inside a pool job. Resolves with PageDigests.status() and { failed, written }.
 */
window.buildPageDigests = function buildPageDigests({ onProgress = null, outside = false } = {}) {
  const st = pageDigestState;
  if (st.running) return st.running;
  st.stopping = false;
  st.running = (async () => {
    const list = PageDigests.pages(caseData);
    if (PageDigests.prune(caseData, list)) saveCaseState();
    const { todo, done: already, total } = PageDigests.plan(caseData, list);
    const batches = PageDigests.batches(todo);
    const model = pageDigestModel();
    let written = 0, failed = 0, finished = 0;
    st.progress = { done: already, total, failed: 0 };
    const tell = () => { st.progress = { done: PageDigests.status(caseData, list).done, total, failed }; if (onProgress) onProgress(st.progress); if (window.renderPageDigests) renderPageDigests(); };
    tell();
    const one = batch => {
      const ctl = new AbortController();
      st.controllers.add(ctl);
      return streamFetchJSON({ model: MODEL_NAME, messages: PageDigests.messages(batch), temperature: 0.1, response_format: PageDigests.SCHEMA },
        `Page digests (${batch[0].ref}, Pg ${batch[0].page})`, { signal: ctl.signal, ...(model ? { model } : {}) }).finally(() => st.controllers.delete(ctl));
    };
    await Promise.all(batches.map((batch, i) => {
      const work = () => (st.stopping ? Promise.resolve(null) : one(batch));
      const job = window.agentPool
        ? agentPool.run(work, { label: `Page digests · ${i + 1} of ${batches.length}`, group: "page-digests", outside, onStop: () => { st.stopping = true; } })
        : work();
      return Promise.resolve(job).then(reply => {
        if (!reply) return;
        const got = PageDigests.parse(reply, batch);
        written += PageDigests.apply(caseData, got, { model: model || MODEL_NAME });
        if (got.length < batch.length) failed += batch.length - got.length;
        if (got.length) saveCaseState();
      }, () => { failed += batch.length; }).finally(() => { finished += 1; tell(); });
    }));
    const out = { ...PageDigests.status(caseData, list), failed, written, stopped: st.stopping };
    st.progress = { done: out.done, total: out.total, failed };
    return out;
  })().finally(() => { st.running = null; if (window.renderPageDigests) renderPageDigests(); });
  return st.running;
};

window.stopPageDigests = function stopPageDigests() {
  const st = pageDigestState;
  st.stopping = true;
  st.controllers.forEach(c => { try { c.abort(); } catch {} });
  try { agentPool.stopGroup("page-digests"); } catch {}
};

let pdBox = null;
window.renderPageDigests = function renderPageDigests() {
  if (!pdBox || !pdBox.isConnected) return;
  const st = pageDigestState, s = PageDigests.status(caseData);
  const run = !!st.running;
  pdBox.querySelector(".pd-status").textContent = s.total
    ? `${s.done} of ${s.total} pages have a digest${run ? " (writing…)" : ""}${st.progress && st.progress.failed ? `; ${st.progress.failed} couldn't be done` : ""}.`
    : "No pages with text yet.";
  pdBox.querySelector('[data-act="build"]').disabled = run || !s.left;
  pdBox.querySelector('[data-act="stop"]').hidden = !run;
  const bar = pdBox.querySelector("progress");
  bar.max = Math.max(1, s.total); bar.value = s.done;
};

window.openPageDigests = function openPageDigests() {
  pdBox = document.createElement("div");
  pdBox.className = "pd";
  pdBox.innerHTML = `<p class="field-hint">A one- or two-line digest of every page (who, what, dates, amounts), written once in the background. When an agent looks through the documents it sees each page's digest, so even a small model picks the right page in one step. Digests only point the way: answers still quote the page itself. A page whose text changes gets a new digest.</p>
    <p class="pd-status" role="status"></p><progress class="pd-bar" value="0" max="1"></progress>
    <div class="pd-actions"><button type="button" class="btn btn-primary" data-act="build">Write digests</button> <button type="button" class="btn" data-act="stop" hidden>Stop</button></div>
    <label class="pd-model">Model for digests (LM Studio) <input class="field-input" name="model" placeholder="Blank: the chat model" value="${esc(pageDigestModel())}"></label>
    <p class="field-hint">A small, fast model is enough. Runs in the Subagents panel with your at-the-same-time limit; Night shift can run it too.</p>`;
  pdBox.querySelector('[data-act="build"]').addEventListener("click", () => {
    buildPageDigests().then(r => notify(r.stopped ? "Stopped writing digests." : `${r.done} of ${r.total} pages have a digest.`, r.failed ? "warning" : "success"), e => notify(e.message, "error"));
    renderPageDigests();
  });
  pdBox.querySelector('[data-act="stop"]').addEventListener("click", stopPageDigests);
  pdBox.querySelector("[name=model]").addEventListener("change", e => pageDigestModel(e.target.value));
  openDialog({ title: "Page digests", content: pdBox, actions: [{ label: "Close", value: "cancel" }] });
  renderPageDigests();
};
