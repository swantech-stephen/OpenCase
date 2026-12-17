// Function Module: runDocSweep, openDocSweep, addSweepFinding
// Big document sweep (#594): the page viewer's "Sweep this document" button and the agent's sweep_document tool.
// The document is cut into page ranges sized to the model (DocSweep.rangeSize), each range is read by its own
// subagent in the shared pool (so they show in the Subagents panel and follow its at-once limit), and the
// findings are merged with page cites. Findings are suggestions: a person adds the ones they want to the
// chronology, with a citation to the page.

window.docSweepResults = null;   // the last sweep: { ref, title, question, items, ranges, failed, dropped, running }

const dsListeners = new Set();
const dsNotify = () => dsListeners.forEach(fn => { try { fn(); } catch { /* closed dialog */ } });

/**
 * Sweeps a document for a question. `document` is its label ("Exhibit 3", "Defendant's Responses") or a
 * DocBrowser entry. `outside` runs without waiting for a pool slot (a tool called from inside a subagent).
 * Resolves { ref, items, ranges, failed, dropped, stopped, note }.
 */
window.runDocSweep = async function runDocSweep({ document: wanted, question, outside = false } = {}) {
  const d = wanted && wanted.doc ? wanted : DocBrowser.find(caseData, wanted);
  if (!d) return { items: [], ranges: 0, failed: 0, dropped: 0, note: `No document called "${wanted}". List the documents to see their labels.` };
  const q = String(question || "").trim();
  if (!q) return { ref: d.ref, items: [], ranges: 0, failed: 0, dropped: 0, note: "Say what to look for." };
  const pages = Array.isArray(d.doc.pages) ? d.doc.pages : [];
  await checkAiAvailability();
  if (!aiAvailable) return { ref: d.ref, items: [], ranges: 0, failed: 0, dropped: 0, note: "No AI model is connected. Connect one in AI settings to sweep a document." };

  let tokens = 0;
  try { tokens = typeof modelContextTokens === "function" ? await modelContextTokens() : 0; } catch {}
  const ranges = DocSweep.ranges(pages.length, DocSweep.rangeSize(pages, tokens));
  const state = window.docSweepResults = { ref: d.ref, title: DocBrowser.titleOf ? DocBrowser.titleOf(d.doc) : d.ref, question: q, items: [], ranges: ranges.length, done: 0, failed: 0, dropped: 0, running: true, stopped: false };
  dsNotify();
  const found = [];
  await Promise.all(ranges.map(({ from, to }) => agentPool.run(async job => {
    try {
      if (job.stopped()) return;
      const part = pages.slice(from - 1, to);
      const reply = await streamFetchJSON({
        model: MODEL_NAME,
        messages: DocSweep.messages({ question: q, label: d.ref, pages: part, from }),
        temperature: 0,
        response_format: DocSweep.SCHEMA
      }, `Sweeping ${d.ref}, pages ${from}–${to}`, { signal: job.signal, job: "browse" });
      if (job.stopped()) return;
      const { items, dropped } = DocSweep.clean(reply, { pages: part, from });
      found.push(items);
      state.dropped += dropped;
      state.items = DocSweep.merge(found);
    } catch (err) {
      if (!job.stopped()) { state.failed++; logAI("Sweep", `${d.ref}, pages ${from}–${to}: ${err.message || err}`); }
    } finally {
      state.done++;
      dsNotify();
    }
  }, { label: `Sweep · ${d.ref} pp. ${from}–${to}`, group: `sweep:${d.ref}`, outside, onStop: () => { state.stopped = true; } })));
  state.running = false;
  state.items = DocSweep.merge(found);
  dsNotify();
  logAI("Sweep", `${d.ref}: ${state.items.length} found in ${ranges.length} range${ranges.length === 1 ? "" : "s"}${state.failed ? `, ${state.failed} failed` : ""}${state.dropped ? `, ${state.dropped} quote${state.dropped === 1 ? "" : "s"} not on the pages dropped` : ""}`);
  return { ref: d.ref, items: state.items, ranges: ranges.length, failed: state.failed, dropped: state.dropped, stopped: state.stopped, note: "" };
};

/** Adds one finding to the chronology as a Pending fact citing its page. Returns its index, or -1 if already there. */
window.addSweepFinding = function addSweepFinding(item, { date = "", ref = docSweepResults && docSweepResults.ref } = {}) {
  const d = DocBrowser.find(caseData, ref);
  const event = ChatAgent.cleanEventText(`${item.what ? `${item.what} ` : ""}“${item.quote}”`);
  if (!Array.isArray(caseData.timeline)) caseData.timeline = [];
  if (ChatAgent.findSimilarEvent(caseData.timeline, date, event) !== -1) return -1;
  // Exhibits are cited with a tag; other documents by name in the text
  const cites = d && d.kind === "exhibit" ? [ChatAgent.citationTag(d.doc.id, item.page)] : [];
  caseData.timeline.push({
    date,
    event: cites.length ? ChatAgent.withCitations(event, cites) : `${event} (${ref}, Pg ${item.page})`,
    status: "Pending",
    response: "",
    servedBy: PartySide.defaultSide("timeline", caseData.partyRole, "manual")
  });
  saveCaseState();
  renderAll();
  return caseData.timeline.length - 1;
};

/** The sweep dialog for a document: a question, then the findings as they come in */
window.openDocSweep = function openDocSweep(ref, { question = "" } = {}) {
  const d = DocBrowser.find(caseData, ref);
  if (!d) { notify(`No document called "${ref}"`, "error"); return; }
  document.getElementById("docSweepDialog")?.remove();
  const dlg = document.createElement("dialog");
  dlg.id = "docSweepDialog";
  dlg.className = "doc-sweep-dialog";
  dlg.setAttribute("aria-labelledby", "docSweepTitle");
  const pages = (d.doc.pages || []).length;
  dlg.innerHTML = `
    <form method="dialog" class="doc-sweep-form">
      <h2 id="docSweepTitle">Sweep ${esc(d.ref)}</h2>
      <p class="panel-hint">Every page is read: the ${pages} page${pages === 1 ? "" : "s"} are split into parts, each read by its own subagent (see the Subagents panel), and what they find is listed here with its page. Nothing is added to the case until you add it.</p>
      <label for="docSweepQuestion">What to look for</label>
      <textarea id="docSweepQuestion" rows="2" placeholder="e.g. every date the roof was inspected, and by whom">${esc(question)}</textarea>
      <div class="doc-sweep-actions">
        <button type="button" class="btn btn-primary" data-ds="start">Sweep</button>
        <button type="button" class="btn" data-ds="stop" hidden>Stop</button>
        <button type="submit" class="btn" value="close">Close</button>
      </div>
      <div class="doc-sweep-status" role="status" aria-live="polite"></div>
      <ol class="doc-sweep-list"></ol>
    </form>`;
  document.body.appendChild(dlg);
  const status = dlg.querySelector(".doc-sweep-status");
  const list = dlg.querySelector(".doc-sweep-list");
  const startBtn = dlg.querySelector('[data-ds="start"]');
  const stopBtn = dlg.querySelector('[data-ds="stop"]');
  const added = new Set();
  const paint = () => {
    const s = docSweepResults;
    if (!s || s.ref !== d.ref) return;
    startBtn.disabled = s.running;
    stopBtn.hidden = !s.running;
    status.textContent = s.running
      ? `Reading part ${Math.min(s.done + 1, s.ranges)} of ${s.ranges}… ${s.items.length} found so far.`
      : `${s.items.length ? `Found ${s.items.length}` : "Nothing found"} in ${s.ranges} part${s.ranges === 1 ? "" : "s"}${s.failed ? `; ${s.failed} part${s.failed === 1 ? "" : "s"} couldn't be read` : ""}${s.dropped ? `; ${s.dropped} quote${s.dropped === 1 ? " wasn't" : "s weren't"} on the page and ${s.dropped === 1 ? "was" : "were"} left out` : ""}.`;
    list.innerHTML = s.items.map((it, i) => `
      <li class="doc-sweep-item">
        <div><button type="button" class="link-btn" data-ds-page="${it.page}">Pg ${it.page}</button> ${esc(it.what)}</div>
        <blockquote>“${esc(it.quote)}”</blockquote>
        <button type="button" class="btn btn-sm" data-ds-add="${i}" ${added.has(`${it.page}|${it.quote}`) ? "disabled" : ""}>${added.has(`${it.page}|${it.quote}`) ? "Added" : "Add to chronology"}</button>
      </li>`).join("");
  };
  dsListeners.add(paint);
  dlg.addEventListener("close", () => { dsListeners.delete(paint); dlg.remove(); });
  startBtn.addEventListener("click", async () => {
    const q = dlg.querySelector("#docSweepQuestion").value.trim();
    if (!q) { dlg.querySelector("#docSweepQuestion").focus(); return; }
    const out = await runDocSweep({ document: d, question: q });
    if (out.note) status.textContent = out.note;
  });
  stopBtn.addEventListener("click", () => agentPool.stopGroup(`sweep:${d.ref}`));
  list.addEventListener("click", e => {
    const add = e.target.closest("[data-ds-add]");
    if (add) {
      const it = docSweepResults.items[Number(add.dataset.dsAdd)];
      // Already in the chronology counts as added too
      addSweepFinding(it, { ref: d.ref });
      added.add(`${it.page}|${it.quote}`);
      paint();
      return;
    }
    const pg = e.target.closest("[data-ds-page]");
    if (pg) openPageViewer(d.kind, d.index, Number(pg.dataset.dsPage) - 1, pg);
  });
  if (docSweepResults && docSweepResults.ref === d.ref) paint();
  dlg.showModal();
  dlg.querySelector("#docSweepQuestion").focus();
};
