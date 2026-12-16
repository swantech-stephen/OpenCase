// Function Module: caseBoardSuggestConnections — the "Suggest connections" button on each case board card.
// First the card's #[…] tags are linked (and any card whose tags cite it), then the AI is asked about every other
// card on the board in batches, one subagent per batch, in the shared subagent pool (agent-pool.js), so AI
// settings' limit holds across every feature. The agent's suggest_board_connections tool runs the same thing.
// What each subagent is doing shows as a small bubble over the card it is working on.
var caseBoardSuggestRuns = {};

window.caseBoardBubbleHtml = function caseBoardBubbleHtml(cardId) {
  const b = caseBoardUI.bubbles && caseBoardUI.bubbles[cardId];
  if (!b) return "";
  const lines = b.lines.slice(-4);
  return `<div class="board-bubble is-${b.state}${b.main ? " is-main" : ""}" role="status" aria-live="polite" data-bubble="${cardId}">
    ${lines.map(l => `<div class="board-bubble-line">${esc(l)}</div>`).join("")}
    ${b.main ? `<button type="button" class="board-mini board-bubble-close" data-action="${b.state === "working" ? "suggest-stop" : "bubble-close"}" aria-label="${b.state === "working" ? "Stop suggesting" : "Close"}" title="${b.state === "working" ? "Stop" : "Close"}">${b.state === "working" ? "■" : "×"}</button>` : ""}
  </div>`;
};

/** Sets a card's bubble and redraws just that bubble (the whole board isn't redrawn for every line) */
window.caseBoardBubble = function caseBoardBubble(cardId, text, { state = "working", main = false, replace = false, clearAfter = 0 } = {}) {
  if (!caseBoardUI.bubbles) caseBoardUI.bubbles = {};
  const prev = caseBoardUI.bubbles[cardId];
  const b = prev && !replace ? prev : { lines: [], state, main };
  b.state = state;
  b.main = main || b.main;
  if (text) b.lines.push(text);
  caseBoardUI.bubbles[cardId] = b;
  clearTimeout(b.timer);
  if (clearAfter) b.timer = setTimeout(() => { if (caseBoardUI.bubbles[cardId] === b) { delete caseBoardUI.bubbles[cardId]; caseBoardRedrawBubble(cardId); } }, clearAfter);
  caseBoardRedrawBubble(cardId);
};

window.caseBoardRedrawBubble = function caseBoardRedrawBubble(cardId) {
  const el = document.querySelector(`#caseBoard .board-card[data-card="${cardId}"]`);
  if (!el) return;
  el.querySelector(":scope > .board-bubble")?.remove();
  const html = caseBoardBubbleHtml(cardId);
  if (html) el.insertAdjacentHTML("afterbegin", html);
  caseBoardPlaceBubbles();
  el.classList.toggle("is-suggesting", !!(caseBoardUI.bubbles && caseBoardUI.bubbles[cardId] && caseBoardUI.bubbles[cardId].state === "working"));
};

/** A bubble with no room above its card (under the toolbar) goes below the card instead */
window.caseBoardPlaceBubbles = function caseBoardPlaceBubbles() {
  const viewport = document.querySelector("#caseBoard .board-viewport");
  if (!viewport) return;
  const top = viewport.getBoundingClientRect().top;
  viewport.querySelectorAll(".board-bubble").forEach(bubble => {
    bubble.classList.remove("is-below");
    if (bubble.getBoundingClientRect().top < top + 4) bubble.classList.add("is-below");
  });
};

/**
 * Resolves with { tagLinks, suggested, declined, unanswered, stopped } (or null when it was already running).
 * `outside` runs the batches without pool slots, for a caller that already holds one (a chat subagent).
 */
window.caseBoardSuggestConnections = async function caseBoardSuggestConnections(cardId, { outside = false } = {}) {
  if (caseBoardSuggestRuns[cardId]) return null;
  const run = { stopped: false };
  const totals = { tagLinks: 0, added: 0, declined: 0, unanswered: [] };
  const summary = (note = "") => ({ tagLinks: totals.tagLinks, suggested: totals.added, declined: totals.declined, unanswered: totals.unanswered, stopped: run.stopped, ...(totals.error ? { error: totals.error } : {}), ...(note ? { note } : {}) });
  caseBoardSuggestRuns[cardId] = run;
  const say = (text, opts = {}) => caseBoardBubble(cardId, text, { main: true, ...opts });
  try {
    say("Linking #[…] tags…", { replace: true });
    const tagged = BoardSuggest.connectTags(caseData, cardId);
    const tagNew = tagged.filter(r => r.status !== "unchanged");
    totals.tagLinks = tagNew.length;
    if (tagNew.length) { saveCaseState(); renderCaseBoard(); }
    say(tagged.length ? `Linked ${tagNew.length} from #tags (${tagged.length} cited)` : "No #[…] tags to link");

    const all = BoardSuggest.candidates(caseData, cardId);
    if (!all.length) { say("No other unconnected cards on the board.", { state: "done" }); return summary("No other unconnected cards on the board."); }
    await checkAiAvailability();
    if (!aiAvailable) { say("No AI model is connected (AI settings), so only the #tags were linked.", { state: "done" }); return summary("No AI model is connected, so only the #tags were linked."); }

    // One subagent per batch; fewer, bigger batches when AI settings caps the subagents
    const limits = typeof agentLimits === "function" ? agentLimits() : { subagents: 10, parallel: 3 };
    let size = BoardSuggest.BATCH;
    if (limits.subagents > 0 && Math.ceil(all.length / size) > limits.subagents) size = Math.ceil(all.length / limits.subagents);
    const batches = BoardSuggest.batches(all, size);
    const atOnce = limits.parallel > 0 ? Math.min(limits.parallel, batches.length) : batches.length;
    say(`Asking about ${all.length} card${all.length === 1 ? "" : "s"}: ${batches.length} subagent${batches.length === 1 ? "" : "s"}${batches.length > 1 ? `, ${atOnce} at a time` : ""}`);

    const ask = async (list, n, signal) => {
      const reply = await streamFetchJSON({
        model: MODEL_NAME,
        messages: BoardSuggest.messages(caseData, cardId, list),
        temperature: 0.1,
        response_format: BoardSuggest.SCHEMA
      }, `Suggesting connections (${n} of ${batches.length})`, { signal });
      return BoardSuggest.accept(caseData, cardId, list, reply && reply.decisions);
    };
    const work = async (batch, i, signal) => {
      if (run.stopped) return;
      const n = i + 1;
      const selfRef = BoardSuggest.refOf(caseData, CaseBoard.boardOf(caseData).cards.find(x => x.id === cardId));
      batch.forEach(c => caseBoardBubble(c.cardId, `Subagent ${n} · vs ${selfRef}…`, { replace: true }));
      say(`Subagent ${n}/${batches.length}: ${batch.map(c => c.ref).slice(0, 3).join(", ")}${batch.length > 3 ? ` +${batch.length - 3}` : ""}`);
      let out;
      try {
        out = await ask(batch, n, signal);
        // Every card must get an answer: ask again once about any the model skipped
        if (out.missing.length && !run.stopped) {
          const again = await ask(out.missing, n, signal);
          out = { added: [...out.added, ...again.added], declined: [...out.declined, ...again.declined], missing: again.missing, errors: [...out.errors, ...again.errors] };
        }
      } catch (err) {
        if (AiRetry.isStop(err) || run.stopped) { batch.forEach(c => caseBoardBubble(c.cardId, "Stopped", { replace: true, clearAfter: 3000 })); return; }
        batch.forEach(c => caseBoardBubble(c.cardId, "No answer (AI error)", { state: "error", replace: true, clearAfter: 5000 }));
        say(`Subagent ${n}: ${err.message || "AI error"}`);
        totals.unanswered.push(...batch.map(c => c.ref));
        return;
      }
      totals.added += out.added.length;
      totals.declined += out.declined.length;
      totals.unanswered.push(...out.missing.map(c => c.ref));
      out.added.forEach(a => caseBoardBubble(a.cardId, `${a.outgoing ? "←" : "→"} ${a.type} (suggested)`, { state: "done", replace: true, clearAfter: 6000 }));
      out.declined.forEach(ref => { const c = batch.find(x => x.ref === ref); if (c) caseBoardBubble(c.cardId, "Not connected", { state: "done", replace: true, clearAfter: 3000 }); });
      out.missing.forEach(c => caseBoardBubble(c.cardId, "No answer", { state: "error", replace: true, clearAfter: 5000 }));
      if (out.added.length) { saveCaseState(); renderCaseBoard(); }
      say(`Subagent ${n} done: ${out.added.length} suggested`);
    };
    const group = `board:${cardId}`;
    run.jid = typeof journalBegin === "function" ? journalBegin("board-suggest", { cardId }, "Suggest connections") : null;
    await Promise.all(batches.map((batch, i) => agentPool.run(job => work(batch, i, job.signal), {
      label: `Board · ${BoardSuggest.refOf(caseData, CaseBoard.boardOf(caseData).cards.find(x => x.id === cardId)) || "card"} (${i + 1}/${batches.length})`,
      group, outside, onStop: () => { run.stopped = true; }
    })));
    const end = run.stopped ? "Stopped. " : "Done. ";
    say(`${end}${tagNew.length} tag link${tagNew.length === 1 ? "" : "s"}, ${totals.added} suggestion${totals.added === 1 ? "" : "s"} (dashed: ✓ to accept)${totals.unanswered.length ? `; no answer for ${totals.unanswered.join(", ")}` : ""}.`, { state: "done" });
  } catch (err) {
    say(`Stopped: ${err.message || err}`, { state: "error" });
    totals.error = err.message || String(err);
  } finally {
    if (run.jid) journalEnd(run.jid);
    delete caseBoardSuggestRuns[cardId];
    // The tag step may have re-rendered while a subagent was mid-bubble: keep the main bubble showing
    caseBoardRedrawBubble(cardId);
  }
  return summary();
};

window.caseBoardStopSuggesting = function caseBoardStopSuggesting(cardId) {
  if (caseBoardSuggestRuns[cardId]) caseBoardSuggestRuns[cardId].stopped = true;
  agentPool.stopGroup(`board:${cardId}`);
  caseBoardBubble(cardId, "Stopping after the subagents running now…", { main: true });
};
