// Record cite check (#605): the editor's "Check record cites" button. Every sentence that cites an exhibit page
// gets a subagent (shared pool) that reads that page and says whether it supports the sentence, with a quote
// that must be on the page. Cites to pages that don't exist are flagged without asking the model.

/** Check a draft's record cites: { results, summary }. `outside`: called from inside a pool job (the agent) */
window.checkRecordCites = async function checkRecordCites({ draftId, outside = false, onProgress } = {}) {
  if (typeof flushActiveDraft === "function") flushActiveDraft();
  const draft = (caseData.drafts || []).find(d => d.id === (draftId || activeDraftId));
  if (!draft) return { error: "Open a draft first." };
  const holder = document.createElement("div");
  holder.innerHTML = sanitizeHTML(draft.html);
  holder.querySelectorAll("[data-toa]").forEach(el => el.remove());
  holder.querySelectorAll("p, h1, h2, h3, h4, h5, h6, li, div, br").forEach(el => el.insertAdjacentText(el.tagName === "BR" ? "afterend" : "beforeend", "\n"));
  const found = RecordCites.claims(holder.textContent || "");
  const results = found.map(c => ({ ...c, verdict: "", quote: "", reason: "" }));
  let done = 0;
  const tick = () => { done++; if (onProgress) onProgress(done, results.length); };
  await Promise.all(results.map(r => {
    const page = RecordCites.target(caseData, r.ref);
    if (page.error) { Object.assign(r, { verdict: "bad_cite", reason: page.error }); tick(); return null; }
    r.page = page.label;
    if (!page.text.trim()) { Object.assign(r, { verdict: "no_text", reason: `${page.label} has no text yet (a scan not read). Read it yourself or run text recognition.` }); tick(); return null; }
    return agentPool.run(async job => {
      try {
        const reply = await streamFetchJSON({ model: MODEL_NAME, temperature: 0, messages: RecordCites.messages(r, page), response_format: RecordCites.SCHEMA },
          `Checking a cite to ${page.label}`, { signal: job.signal, job: "record-cites" });
        if (job.stopped()) { Object.assign(r, { verdict: "unverified", reason: "Stopped." }); return; }
        Object.assign(r, RecordCites.verify(reply, page.text));
      } catch (err) {
        Object.assign(r, { verdict: "unverified", reason: `Couldn't check: ${err.message}` });
      } finally { tick(); }
    }, { label: `Cite · ${page.label}`, group: "record-cites", outside });
  }));
  const summary = RecordCites.summary(results);
  draft.recordCiteCheck = { at: new Date().toISOString(), summary, problems: RecordCites.problems(results).length };
  saveCaseState();
  return { results, summary };
};

// Select the sentence in the open draft
window.selectDraftSentence = function selectDraftSentence(text) {
  const paper = document.getElementById("pleadingPaper");
  if (!paper || !text) return false;
  const needle = String(text).slice(0, 60);
  const walker = document.createTreeWalker(paper, NodeFilter.SHOW_TEXT);
  let node;
  while ((node = walker.nextNode())) {
    const at = node.nodeValue.indexOf(needle);
    if (at < 0) continue;
    const range = document.createRange();
    range.setStart(node, at);
    range.setEnd(node, Math.min(node.nodeValue.length, at + String(text).length));
    const sel = window.getSelection();
    sel.removeAllRanges(); sel.addRange(range);
    node.parentElement.scrollIntoView({ block: "center" });
    return true;
  }
  return false;
};

function recordCiteRowsHtml(results) {
  const order = { not_supported: 0, bad_cite: 1, partly: 2, unverified: 3, no_text: 4, supported: 5 };
  return `<ul class="record-cite-list">${[...results].map((r, i) => ({ r, i })).sort((a, b) => order[a.r.verdict] - order[b.r.verdict] || a.i - b.i).map(({ r, i }) => `
    <li class="record-cite is-${esc(r.verdict)}">
      <span class="record-cite-verdict">${esc(RecordCites.VERDICTS[r.verdict] || r.verdict)}</span>
      <div class="record-cite-body">
        <div>${esc(r.claim)} <span class="muted">(${esc(r.ref)})</span></div>
        ${r.quote ? `<blockquote>${esc(r.quote)}</blockquote>` : ""}
        ${r.reason ? `<div class="muted">${esc(r.reason)}</div>` : ""}
        <button type="button" class="btn-link" data-cite="${i}">Select in draft</button>
      </div>
    </li>`).join("")}</ul>`;
}

/** The editor button */
window.openRecordCiteCheck = async function openRecordCiteCheck() {
  if (!activeDraftId) return notify("Open a draft first.", "info");
  notify("Checking record cites: one subagent per cite…", "info");
  const out = await checkRecordCites({ onProgress: (d, n) => { if (d === n || d % 5 === 0) notify(`Checked ${d} of ${n} cites…`, "info"); } });
  if (out.error) return notify(out.error, "info");
  const box = document.createElement("div");
  box.className = "record-cite-results";
  box.innerHTML = `<p><strong>${esc(out.summary)}.</strong> This says whether each cited page says what the sentence claims. It doesn't judge the argument.</p>${out.results.length ? recordCiteRowsHtml(out.results) : ""}`;
  box.addEventListener("click", e => {
    const b = e.target.closest("[data-cite]");
    if (!b) return;
    const r = out.results[Number(b.dataset.cite)];
    b.closest("dialog")?.close("close");
    setTimeout(() => selectDraftSentence(r.sentence.replace(/#\[[^\]]*\]\s*/g, "").slice(0, 60)), 50);
  });
  await openDialog({ title: "Record cite check", content: box, actions: [{ label: "Close", value: "close", variant: "primary" }] });
  return out;
};
