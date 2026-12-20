// Function Module: explainText, the "Explain" button on selected text (issue #283)
// Select any legal text in SuperSuit (an order on a page, a rule in the law library, their motion, a draft) and press
// Explain: a plain-language explanation of what it says, what it means for you, what you must do, and the deadline it
// creates, which goes on the court calendar with one button. The date is counted by SuperSuit, not the AI
// (explain-text.js).

const EXPLAIN_MIN_CHARS = 20;

/** The explanation of `text`: { plain, forYou, mustDo, terms, deadline } (ExplainText.normalize) */
window.fetchExplanation = async function fetchExplanation(text, { source = "", outside = false } = {}) {
  const ctx = getDocumentContext();
  const messages = ExplainText.buildMessages(text, {
    role: ctx.activeRole.toLowerCase(),
    jurisdiction: ctx.jurisdiction && ctx.jurisdiction.name,
    today: DiscoveryResponse.todayIso(),
    source,
    language: (I18n.LANGUAGES.find(l => l.id === currentLanguage()) || {}).ai || ""
  });
  const run = () => streamFetchJSON({
    model: MODEL_NAME, temperature: 0, messages,
    response_format: { type: "json_schema", json_schema: { name: "plain_explanation", strict: true, schema: ExplainText.SCHEMA } }
  }, "Explaining the selected text");
  const reply = window.agentPool ? await agentPool.run(() => run(), { label: "Explain this", group: "explain", outside }) : await run();
  return ExplainText.normalize(reply, text);
};

/** Adds an explained deadline to the court calendar; false when it was already there */
window.addExplainedDeadline = function addExplainedDeadline(deadline, { source = "" } = {}) {
  const event = ExplainText.calendarEvent(deadline, { source });
  if (!event) return false;
  const added = ExplainText.addToCalendar(caseData, event);
  if (added) { saveCaseState(); renderAll(); }
  return added;
};

const explainDeadlineHtml = d => {
  if (!d) return `<p class="explain-none">This text doesn't set a deadline.</p>`;
  const how = d.kind === "counted"
    ? `${d.amount} ${d.business ? "court " : ""}${d.unit}${d.amount === 1 ? "" : "s"} ${d.direction === -1 ? "before" : "after"} ${esc(d.from || "the start")}`
    : "";
  return `
    <div class="explain-deadline">
      <strong>${esc(d.what)}</strong>
      ${how ? `<span>${how}${d.reason ? ` (${esc(d.reason)})` : ""}.</span>` : ""}
      ${d.quote ? `<q>${esc(d.quote)}</q>` : ""}
      ${d.kind === "counted" ? `<label class="explain-start">Counted from <input type="date" value="${esc(d.startDate)}" data-explain-start></label>` : ""}
      <div class="explain-due">${d.date ? `Due <strong>${esc(DiscoveryResponse.formatDate(d.date))}</strong>` : "Enter the date it's counted from to work out the due date."}</div>
      <button type="button" class="btn btn-small btn-primary" data-explain-add${d.date ? "" : " disabled"}>Add to calendar</button>
    </div>`;
};

window.explainText = async function explainText(text, { source = "" } = {}) {
  const clean = String(text || "").trim();
  if (!clean) return null;
  const content = document.createElement("div");
  content.className = "explain-this";
  const done = openDialog({ title: "Explain this", content, actions: [{ label: "Close", value: null }] });
  const quoted = clean.length > 400 ? `${clean.slice(0, 399)}…` : clean;
  const clipped = clean.length > ExplainText.MAX_TEXT ? `<p class="field-hint">That's a long selection: only the first ${ExplainText.MAX_TEXT.toLocaleString()} characters are explained.</p>` : "";
  content.innerHTML = `<blockquote class="explain-quote">${esc(quoted)}</blockquote>${clipped}<p class="explain-wait" role="status">Reading it…</p>`;
  if (!aiAvailable) {
    content.querySelector(".explain-wait").innerHTML = `Explain this needs an AI model. <button type="button" class="btn btn-small" data-explain-settings>Open AI settings</button>`;
    content.querySelector("[data-explain-settings]").addEventListener("click", () => openAiSettings());
    return done;
  }
  let result;
  for (;;) {
    try {
      result = await fetchExplanation(clean, { source });
      break;
    } catch (err) {
      if (!content.isConnected) return done;
      const wait = content.querySelector(".explain-wait");
      wait.innerHTML = `Couldn't explain it: ${esc(err.message || String(err))} <button type="button" class="btn btn-small" data-explain-retry>Try again</button>`;
      await new Promise(resolve => wait.querySelector("[data-explain-retry]").addEventListener("click", resolve, { once: true }));
      wait.textContent = "Reading it…";
    }
  }
  if (!content.isConnected) return done; // closed while it was reading
  let deadline = result.deadline;
  const render = () => {
    content.innerHTML = `
      <blockquote class="explain-quote">${esc(quoted)}</blockquote>${clipped}
      <h5>What it says</h5><p>${esc(result.plain || "No explanation came back.")}</p>
      ${result.forYou ? `<h5>What it means for you</h5><p>${esc(result.forYou)}</p>` : ""}
      ${result.mustDo.length ? `<h5>What you must do</h5><ul>${result.mustDo.map(s => `<li>${esc(s)}</li>`).join("")}</ul>` : ""}
      <h5>Deadline</h5>${explainDeadlineHtml(deadline)}
      ${result.terms.length ? `<h5>Terms</h5><dl class="explain-terms">${result.terms.map(t => `<dt>${esc(t.term)}</dt><dd>${esc(t.meaning)}</dd>`).join("")}</dl>` : ""}
      <p class="next-steps-disclaimer">${esc(ExplainText.DISCLAIMER)}</p>
      <p><button type="button" class="btn btn-small" data-explain-read>Read aloud</button></p>`;
  };
  render();
  content.addEventListener("change", e => {
    if (!e.target.matches("[data-explain-start]")) return;
    deadline = ExplainText.countDeadline(deadline, e.target.value);
    render();
  });
  content.addEventListener("click", e => {
    const read = e.target.closest("[data-explain-read]");
    if (read) {
      const parts = [result.plain, result.forYou, ...(result.mustDo.length ? ["What you must do.", ...result.mustDo] : [])].filter(Boolean);
      readAloud(parts.map(p => /[.!?]$/.test(p.trim()) ? p : `${p}.`).join("\n\n"), read);
      return;
    }
    const add = e.target.closest("[data-explain-add]");
    if (!add || !deadline || !deadline.date) return;
    const added = addExplainedDeadline(deadline, { source });
    add.disabled = true;
    add.textContent = added ? "Added to the calendar" : "Already on the calendar";
    notify(added ? `Added "${deadline.what}" (due ${DiscoveryResponse.formatDate(deadline.date)}) to the court calendar.` : "That deadline is already on the calendar.", added ? "success" : "info");
  });
  return done;
};

// --- The Explain button that follows a text selection -----------------------------------------------------
// One button, shown next to a selection of at least EXPLAIN_MIN_CHARS characters. It hides when the selection
// goes, on a click elsewhere, on scroll or resize, on Escape, and once pressed; a selection that was dismissed
// doesn't bring it back until the selection changes.

/** Where the selected text came from: the open page viewer's exhibit, a draft, or the workspace */
function explainSourceOf(node) {
  const el = node && (node.nodeType === 1 ? node : node.parentElement);
  if (!el) return "";
  const dialog = el.closest("dialog[open]");
  const title = dialog && dialog.querySelector("h2, h3, .dialog-title, #pleadingTitle");
  return title ? title.textContent.trim().slice(0, 120) : "";
}

const explainSel = { dismissed: "", timer: 0 };

function explainSelectionButton() {
  let btn = document.getElementById("explainSelectionBtn");
  if (btn) return btn;
  btn = document.createElement("button");
  btn.type = "button";
  btn.id = "explainSelectionBtn";
  btn.className = "btn btn-small btn-primary explain-selection-btn";
  btn.textContent = "Explain";
  btn.title = "Explain the selected text in plain words (Esc to hide)";
  btn.hidden = true;
  // Keep the selection when the button is pressed
  btn.addEventListener("mousedown", e => e.preventDefault());
  btn.addEventListener("click", () => {
    const sel = window.getSelection();
    const text = String(sel || "").trim();
    const source = explainSourceOf(sel && sel.anchorNode);
    hideExplainSelection(true);
    explainText(text, { source });
  });
  return btn;
}

/** Hides the button; `dismiss` keeps it hidden for the current selection */
window.hideExplainSelection = function hideExplainSelection(dismiss = false) {
  const btn = document.getElementById("explainSelectionBtn");
  if (dismiss) explainSel.dismissed = String(window.getSelection() || "").trim();
  if (btn) btn.hidden = true;
};

window.updateExplainSelection = function updateExplainSelection() {
  const sel = window.getSelection();
  const text = String(sel || "").trim();
  if (text !== explainSel.dismissed) explainSel.dismissed = "";
  const anchor = sel && sel.anchorNode && (sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement);
  // Not in form fields, the chat box, the explanation itself, or a dialog that has closed
  const skip = !anchor || !anchor.isConnected || anchor.closest("input, textarea, select, .explain-this, .explain-selection-btn, dialog:not([open])");
  if (text.length < EXPLAIN_MIN_CHARS || skip || !sel.rangeCount || explainSel.dismissed) { hideExplainSelection(); return; }
  const rect = sel.getRangeAt(sel.rangeCount - 1).getBoundingClientRect();
  if (!rect || (!rect.width && !rect.height) || rect.bottom < 0 || rect.top > window.innerHeight) { hideExplainSelection(); return; }
  const btn = explainSelectionButton();
  // Inside an open dialog so it sits above it (a modal dialog is drawn over everything else)
  const host = anchor.closest("dialog[open]") || document.body;
  if (btn.parentElement !== host) host.appendChild(btn);
  btn.hidden = false;
  const below = rect.bottom + 6;
  const top = below + 36 > window.innerHeight ? Math.max(4, rect.top - 38) : below;
  const left = Math.max(8, Math.min(window.innerWidth - 100, rect.right - 60));
  btn.style.top = `${top}px`;
  btn.style.left = `${left}px`;
};

const scheduleExplainSelection = (wait = 120) => {
  clearTimeout(explainSel.timer);
  explainSel.timer = setTimeout(updateExplainSelection, wait);
};
// selectionchange covers the mouse, the keyboard and a long-press on a phone; mouseup shows it without the wait
document.addEventListener("selectionchange", () => scheduleExplainSelection());
document.addEventListener("mouseup", () => scheduleExplainSelection(0));
document.addEventListener("mousedown", e => { if (!e.target.closest || !e.target.closest(".explain-selection-btn")) hideExplainSelection(); }, true);
document.addEventListener("keydown", e => { if (e.key === "Escape") hideExplainSelection(true); });
window.addEventListener("scroll", () => hideExplainSelection(), true);
window.addEventListener("resize", () => hideExplainSelection());
