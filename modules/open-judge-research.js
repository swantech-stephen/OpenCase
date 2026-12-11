// Judge research dialog (issue #224): the judge's past rulings on a kind of motion (CourtListener), saved with
// citations; standing orders and courtroom rules kept with the case; and an AI summary that cites the saved rulings.
window.openJudgeResearch = function openJudgeResearch() {
  const s = JudgeResearch.stateOf(caseData);
  if (!s.judge) s.judge = JudgeResearch.judgeOf(caseData);
  const readOnly = Boolean(window.isSharedReadOnly);
  const wrap = document.createElement("div");
  wrap.className = "judge-dialog";
  const ui = { motion: "summary-judgment", words: "", results: null, summary: null };
  const label = m => (JudgeResearch.MOTIONS[m] || JudgeResearch.MOTIONS.any).label;
  const badge = o => `<span class="judge-outcome is-${esc(o || "unknown")}">${o ? esc(o[0].toUpperCase() + o.slice(1)) : "Outcome not in excerpt"}</span>`;
  const tallyHtml = list => {
    const t = JudgeResearch.tally(list);
    return `<p class="judge-tally"><strong>${t.granted}</strong> granted · <strong>${t.denied}</strong> denied · <strong>${t.mixed}</strong> in part${t.unknown ? ` · ${t.unknown} not shown in the excerpt` : ""}</p>`;
  };
  const resultsHtml = () => {
    const r = ui.results;
    if (!r) return "";
    if (r.loading) return `<p class="muted">Searching…</p>`;
    if (r.error) return `<p class="records-error">${esc(r.error)}</p>`;
    if (!r.results.length) return `<p class="muted">No published opinions found for ${esc(s.judge)} on ${esc(label(ui.motion).toLowerCase())}. Many state trial-court orders are never published: check the court's own records and the searches under Standing orders.</p>`;
    return `<p class="muted">${r.count} found${r.count > r.results.length ? `, the ${r.results.length} most recent shown` : ""}. The outcome is read from the excerpt; open the opinion to confirm.</p>
      ${tallyHtml(r.results)}
      <ul class="records-results">${r.results.map((x, i) => `<li>
        <a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.citation || x.caseName)}</a> ${badge(x.outcome)}
        <div class="muted">${esc(x.court)}${x.dateFiled ? ` · ${esc(x.dateFiled)}` : ""}</div>
        ${x.snippet ? `<div class="judge-snippet">${esc(x.snippet)}</div>` : ""}
        ${readOnly ? "" : s.rulings.some(y => y.url === x.url) ? `<span class="records-done">Saved</span>` : `<button type="button" class="btn-action" data-save="${i}">Save to the case</button>`}
      </li>`).join("")}</ul>`;
  };
  const savedHtml = () => {
    if (!s.rulings.length) return `<p class="muted">No rulings saved yet.</p>`;
    return `${tallyHtml(s.rulings)}<ul class="records-saved">${s.rulings.map(r => `<li>
      <span><a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.citation || r.caseName)}</a> ${badge(r.outcome)}</span>
      <span class="records-meta">${esc(label(r.motion))} · saved ${esc(String(r.savedAt).slice(0, 10))}</span>
      ${readOnly ? "" : `<span class="records-row-buttons"><button type="button" class="btn-action" data-cite="${esc(r.url)}">Copy citation</button><button type="button" class="btn-action" data-unsave="${esc(r.url)}" aria-label="Remove this ruling">✕</button></span>`}
    </li>`).join("")}</ul>`;
  };
  const summaryHtml = () => {
    const m = ui.summary;
    if (!m) return "";
    if (m.loading) return `<p class="muted">Reading the saved rulings…</p>`;
    if (m.error) return `<p class="records-error">${esc(m.error)}</p>`;
    return `<div class="judge-summary"><p>${esc(m.summary)}</p>${m.points.length ? `<ul>${m.points.map(p => `<li>${esc(p.point)}${p.cites.length ? ` <span class="muted">(${p.cites.map(n => esc(m.rulings[n - 1].citation || m.rulings[n - 1].caseName)).join("; ")})</span>` : ""}</li>`).join("")}</ul>` : ""}
      <p class="muted">Drawn only from the rulings and notes saved here. Not legal advice.</p></div>`;
  };
  const exhibits = () => CaseDocs.exhibits(caseData);
  const draw = () => {
    const sources = JudgeResearch.orderSources(caseData);
    wrap.innerHTML = `
      <label class="judge-row">Judge <input class="field-input" data-f="judge" value="${esc(s.judge)}" placeholder="e.g. Hon. Maria Hale" ${readOnly ? "disabled" : ""}></label>
      <section class="records-source">
        <div class="records-source-head"><strong>How this judge has ruled</strong></div>
        <div class="judge-row">
          <select class="field-input" data-f="motion" aria-label="Kind of motion">${Object.entries(JudgeResearch.MOTIONS).map(([id, m]) => `<option value="${id}" ${id === ui.motion ? "selected" : ""}>${esc(m.label)}</option>`).join("")}</select>
          <input class="field-input" data-f="words" value="${esc(ui.words)}" placeholder="Other words (optional), e.g. landlord" aria-label="Other words">
          <button type="button" class="btn" data-run>Search opinions</button>
        </div>
        <div>${resultsHtml()}</div>
      </section>
      <section class="records-source">
        <div class="records-source-head"><strong>Standing orders and courtroom rules</strong></div>
        <p class="muted">Most judges post standing orders or courtroom procedures: page limits, how to schedule hearings, whether a conference is required before a discovery motion. Find them, save them here, and follow them.</p>
        ${sources.length ? `<p class="records-links">${sources.map(x => `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.label)}</a>`).join(" · ")}</p>` : `<p class="muted">Enter the judge's name to get searches.</p>`}
        ${s.orders.length ? `<ul class="records-saved">${s.orders.map(o => `<li><strong>${o.url ? `<a href="${esc(o.url)}" target="_blank" rel="noopener">${esc(o.title)}</a>` : esc(o.title)}</strong>${o.exhibit ? ` <span class="muted">${esc(o.exhibit)}</span>` : ""}${o.notes ? `<span class="muted">${esc(o.notes)}</span>` : ""}${readOnly ? "" : `<span class="records-row-buttons"><button type="button" class="btn-action" data-unorder="${esc(o.id)}" aria-label="Remove this order">✕</button></span>`}</li>`).join("")}</ul>` : ""}
        ${readOnly ? "" : `<details class="records-manual"><summary>Add a standing order</summary>
          <input class="field-input" data-o="title" placeholder="Title, e.g. Standing Order on Civil Motions" aria-label="Order title">
          <input class="field-input" data-o="url" placeholder="Web address (https://…)" aria-label="Order web address">
          <select class="field-input" data-o="exhibit" aria-label="Or an uploaded copy"><option value="">Or pick an uploaded copy…</option>${exhibits().map(ex => `<option value="${esc(ex.id)}">${esc(ex.id)}: ${esc(String(ex.userDescription || ex.description || ex.name || "").slice(0, 60))}</option>`).join("")}</select>
          <input class="field-input" data-o="notes" placeholder="What it requires, e.g. 25-page limit; call chambers before a discovery motion" aria-label="What it requires">
          <button type="button" class="btn" data-order>Add</button></details>`}
        <label class="judge-notes">Your courtroom notes <textarea class="field-input" data-f="notes" rows="3" placeholder="How to address the judge, what to bring, anything chambers told you" ${readOnly ? "disabled" : ""}>${esc(s.notes)}</textarea></label>
      </section>
      <section class="records-source">
        <div class="records-source-head"><strong>Saved rulings</strong>${s.rulings.length ? `<button type="button" class="btn" data-summary>Summarize with AI</button>` : ""}</div>
        ${summaryHtml()}
        ${savedHtml()}
      </section>`;
  };
  const save = () => saveCaseState();
  const run = async () => {
    if (!s.judge) { notify("Enter the judge's name first.", "info"); return; }
    ui.results = { loading: true }; draw();
    try {
      const res = await fetch(`/api/judge/opinions?judge=${encodeURIComponent(s.judge)}&motion=${encodeURIComponent(ui.motion)}&q=${encodeURIComponent(ui.words)}`);
      const out = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(out.error || `HTTP ${res.status}`);
      ui.results = out;
    } catch (err) { ui.results = { error: err.message }; }
    draw();
  };
  const summarize = async () => {
    await checkAiAvailability();
    if (!aiAvailable) { notify("Connect an AI model in AI settings first.", "info"); return; }
    ui.summary = { loading: true }; draw();
    try {
      const json = await streamFetchJSON({ model: MODEL_NAME, messages: JudgeResearch.summaryMessages(caseData, "any"), temperature: 0.2, response_format: JudgeResearch.SUMMARY_SCHEMA }, "Judge research: summary");
      ui.summary = JudgeResearch.cleanSummary(json, caseData, "any");
      if (typeof logAI === "function") logAI("Judge research", ui.summary.summary);
    } catch (err) { ui.summary = { error: err.message }; }
    draw();
  };
  wrap.addEventListener("change", ev => {
    const f = ev.target.dataset.f;
    if (!f) return;
    if (f === "motion") { ui.motion = ev.target.value; return; }
    if (f === "words") { ui.words = ev.target.value; return; }
    s[f] = ev.target.value.trim(); save();
    if (f === "judge") draw();
  });
  wrap.addEventListener("input", ev => { if (ev.target.dataset.f === "words") ui.words = ev.target.value; });
  wrap.addEventListener("click", async ev => {
    const btn = ev.target.closest("button");
    if (!btn) return;
    if (btn.hasAttribute("data-run")) return run();
    if (btn.hasAttribute("data-summary")) return summarize();
    if (btn.dataset.save) { const r = ui.results.results[Number(btn.dataset.save)]; if (r && JudgeResearch.saveRuling(caseData, { ...r, judge: s.judge })) save(); draw(); return; }
    if (btn.dataset.unsave) { JudgeResearch.removeRuling(caseData, btn.dataset.unsave); save(); draw(); return; }
    if (btn.dataset.cite) { const r = s.rulings.find(x => x.url === btn.dataset.cite); if (r) { try { await navigator.clipboard.writeText(r.citation || r.caseName); notify("Citation copied.", "success"); } catch { notify(r.citation || r.caseName, "info"); } } return; }
    if (btn.dataset.unorder) { JudgeResearch.removeOrder(caseData, btn.dataset.unorder); save(); draw(); return; }
    if (btn.hasAttribute("data-order")) {
      const val = k => wrap.querySelector(`[data-o="${k}"]`).value;
      if (val("url") && !/^https?:\/\//i.test(val("url").trim())) { notify("The web address should start with https://", "error"); return; }
      if (!JudgeResearch.addOrder(caseData, { title: val("title"), url: val("url"), exhibit: val("exhibit"), notes: val("notes") })) { notify("Give it a title, a web address or an uploaded copy.", "error"); return; }
      save(); draw();
    }
  });
  draw();
  return openDialog({ title: "Your judge", content: wrap, actions: [{ label: "Close", value: null }] });
};
