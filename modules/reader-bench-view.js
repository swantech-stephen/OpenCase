// Function Module: AI settings → Reader bench (#1216). Reads the made-up sample papers with the text reader and with
// the model you run, scores both field by field, and lets the person keep, per reader, which reading wins. The pay
// stub, estimate, utility bill, loan statement, notice, lease and bank statement readers then ask readerUseModel(kind) whether to
// ask the model at all. Logic lives in reader-bench.js; this is the page side.
const READER_USE_KEY = "supersuit-reader-use";
const READER_LAST_KEY = "supersuit-reader-bench-last";

/** The kept choices, { kind: "model"|"text" } */
window.readerBenchChoices = function readerBenchChoices() {
  try { const v = JSON.parse(localStorage.getItem(READER_USE_KEY) || "{}"); return v && typeof v === "object" ? v : {}; } catch { return {}; }
};
window.saveReaderBenchChoices = function saveReaderBenchChoices(choices) {
  try {
    if (choices && Object.keys(choices).length) localStorage.setItem(READER_USE_KEY, JSON.stringify(choices));
    else localStorage.removeItem(READER_USE_KEY);
  } catch { /* private mode: the readers ask the model as before */ }
};
/** Whether a reader asks the model: only with a model connected, and not when the bench kept the text reader */
window.readerUseModel = function readerUseModel(kind) {
  return ReaderBench.useModel(kind, readerBenchChoices(), !!window.aiAvailable);
};

function readerBenchMods() {
  return { PayStubs: window.PayStubs, RepairEstimates: window.RepairEstimates, UtilityBills: window.UtilityBills, LoanStatements: window.LoanStatements, NoticeReader: window.NoticeReader, LeaseTerms: window.LeaseTerms, Payments: window.Payments, AskAgain: window.AskAgain, ToCheck: window.ToCheck, OrderReader: window.OrderReader, PaperSort: window.PaperSort };
}

/** Runs the bench in the page with the connected model. onProgress(done, total) */
window.runReaderBench = async function runReaderBench({ onProgress = null } = {}) {
  const res = await fetch("/api/ai/reader-papers", { credentials: "same-origin" });
  const { papers = [] } = res.ok ? await res.json() : {};
  if (!papers.length) return { error: "The sample papers aren't on this computer." };
  const callModel = window.aiAvailable ? async ({ messages, response_format }) => {
    const work = () => streamFetchJSON({ model: MODEL_NAME, messages, temperature: 0, response_format }, "Reader bench");
    const reply = await (window.agentPool ? agentPool.run(work, { label: "Reader bench", group: "reader-bench" }) : work());
    return typeof reply === "string" ? (window.ModelJSON ? ModelJSON.parse(reply) : JSON.parse(reply)) : reply;
  } : null;
  let done = 0;
  const result = await ReaderBench.run({ papers, mods: readerBenchMods(), callModel, onPaper: () => onProgress && onProgress(++done, papers.length) });
  const saved = { model: callModel ? String(window.MODEL_NAME || "") : "", at: new Date().toISOString(), choices: ReaderBench.choices(result), ...result };
  try { localStorage.setItem(READER_LAST_KEY, JSON.stringify(saved)); } catch { /* shown, not kept */ }
  return saved;
};

window.renderReaderBench = async function renderReaderBench(el) {
  if (!el) return;
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  let last = null;
  try { last = JSON.parse(localStorage.getItem(READER_LAST_KEY) || "null"); } catch { last = null; }
  if (!last) {
    try { const r = await fetch("/api/ai/reader-bench", { credentials: "same-origin" }); if (r.ok) last = (await r.json()).result; } catch { /* none */ }
  }
  const pct = (a, n) => (n ? `${Math.round((a / n) * 100)}%` : "-");
  const cell = (s) => (s ? `${s.right} of ${s.fields} right (${pct(s.right, s.fields)})${s.wrong ? `, ${s.wrong} wrong` : ""}${s.missing ? `, ${s.missing} left out` : ""}${s.failed ? `, ${s.failed} unreadable` : ""}` : "not run");
  const kept = readerBenchChoices();
  const draw = (result, status = "") => {
    const rows = (result && result.readers) || [];
    el.innerHTML = `
      <p class="panel-hint">Reads made-up pay stubs, estimates, bills, loan statements, notices, leases, bank statements and loose papers to name, with known right answers, once by the text reader alone and once with your model, and counts the fields each got right. A small model can get fields wrong that the text reader gets right; keep the text reader for those papers and they skip the model.</p>
      ${rows.length ? `<p class="panel-hint">${result.model ? `With ${esc(result.model)}` : "Text reader only"}${result.at ? `, ${esc(new Date(result.at).toLocaleString())}` : ""}.</p>
      <table class="ai-bench-table reader-bench-table">
        <thead><tr><th scope="col">Papers</th><th scope="col">Text reader</th><th scope="col">With the model</th><th scope="col">Use</th></tr></thead>
        <tbody>${rows.map(r => `<tr><th scope="row">${esc(r.label)}</th><td>${r.rated ? "Finds the date only" : esc(cell(r.text))}</td><td>${esc(cell(r.model))}${r.askAgain && r.askAgain.asked ? `<br><span class="panel-hint">Asked again ${r.askAgain.asked}: ${r.askAgain.settled} settled right, ${r.askAgain.wrong} wrong, ${r.askAgain.unsettled} left for you</span>` : ""}</td>
          <td>${r.recommend ? `<strong>${r.recommend === "model" ? "The model" : "Text reader"}</strong> <span class="panel-hint">${esc(r.why)}</span>` : r.rated && r.model ? `<span class="panel-hint">${esc(r.why)}</span>` : "-"}${kept[r.kind] ? ` <span class="panel-hint">(kept: ${kept[r.kind] === "model" ? "the model" : "text reader"})</span>` : ""}</td></tr>`).join("")}</tbody>
      </table>` : `<p class="panel-hint">Not run on this computer yet.</p>`}
      <div class="reader-bench-actions">
        <button type="button" class="btn btn-sm" data-rb="run">${window.aiAvailable ? "Run the bench with the current model" : "Run the bench (text reader only, no model connected)"}</button>
        ${rows.some(r => r.recommend) ? `<button type="button" class="btn btn-sm" data-rb="keep">Use these</button>` : ""}
        ${Object.keys(kept).length ? `<button type="button" class="btn btn-sm" data-rb="clear">Ask the model for every reader</button>` : ""}
        <span class="panel-hint" role="status" data-rb-status>${esc(status)}</span>
      </div>`;
    el.querySelector('[data-rb="run"]').addEventListener("click", async () => {
      const status = el.querySelector("[data-rb-status]");
      el.querySelectorAll("button").forEach(b => { b.disabled = true; });
      status.textContent = "Reading the sample papers…";
      try {
        const r = await runReaderBench({ onProgress: (d, n) => { status.textContent = `Read ${d} of ${n} papers…`; } });
        if (r.error) { status.textContent = r.error; el.querySelectorAll("button").forEach(b => { b.disabled = false; }); return; }
        last = r; draw(r, "Done.");
      } catch (err) { status.textContent = `The bench stopped: ${err && err.message ? err.message : err}`; el.querySelectorAll("button").forEach(b => { b.disabled = false; }); }
    });
    el.querySelector('[data-rb="keep"]')?.addEventListener("click", () => {
      Object.keys(kept).forEach(k => delete kept[k]);
      Object.assign(kept, ReaderBench.choices(result));
      saveReaderBenchChoices(kept);
      draw(result, "Kept. The readers use these from now on.");
    });
    el.querySelector('[data-rb="clear"]')?.addEventListener("click", () => {
      Object.keys(kept).forEach(k => delete kept[k]);
      saveReaderBenchChoices({});
      draw(result, "Every reader asks the model again when one is connected.");
    });
  };
  draw(last);
};
