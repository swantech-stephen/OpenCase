// "AI draft" for interrogatories and requests for production: sends the case to the AI, shows the proposed
// items for review, and adds only the ones the user keeps to the case's discovery lists.
// The prompt, mapping, duplicate and limit logic is in discovery-ai.js; this file is the browser side.
// Loaded after app.js, which owns caseData, the AI helpers and the discovery lists used here.

const discoveryDraftRunning = {};

/** Starts from the "AI draft" button above a discovery list. kind is "interrogatories" or "documentRequests". */
async function draftDiscoveryWithAI(kind) {
  const k = DiscoveryAI.KINDS[kind];
  if (!k || discoveryDraftRunning[kind]) return;

  if (!aiAvailable) {
    await discoveryDraftFallback(kind, "No AI model is connected. Choose a provider in AI settings to draft with AI.");
    return;
  }
  if (DiscoveryAI.isEmptyContext(DiscoveryAI.buildContext(caseData))) {
    notify(`Add counts, timeline events or exhibits first, so there is something to draft the ${k.plural} from.`, "error");
    return;
  }

  discoveryDraftRunning[kind] = true;
  try {
    logAI("Drafting Discovery", `Asking for ${k.plural} based on the counts, timeline and exhibits…`);
    const result = await DiscoveryAI.draftItems({
      kind,
      caseData,
      ask: (messages, responseFormat) => streamFetchJSON({
        model: MODEL_NAME,
        messages,
        temperature: 0.4,
        response_format: responseFormat
      }, `Drafting ${k.plural}`)
    });

    if (result.items.length === 0) {
      const why = result.duplicates.length
        ? `Everything the AI proposed repeats ${k.plural} already in the list.`
        : "The AI's reply had no usable items.";
      logAI("Drafting Discovery", why);
      notify(why, "info");
      return;
    }

    logAI("Drafting Discovery", `${result.items.length} proposed ${result.items.length === 1 ? k.noun : k.plural} to review.`);
    const added = await reviewDraftedItems(kind, result);
    if (added === null) {
      logAI("Drafting Discovery", "Review closed. Nothing was added.");
      return;
    }
    logAI("Drafting Discovery", `Added ${added} of ${result.items.length} proposed ${result.items.length === 1 ? k.noun : k.plural}.`);
    notify(added ? `Added ${added} ${added === 1 ? k.noun : k.plural} to the list.` : `No ${k.plural} were added.`, added ? "success" : "info");
  } catch (err) {
    logAI("Error", `Couldn't draft ${k.plural}: ${err.message}`);
    await discoveryDraftFallback(kind, `Couldn't draft ${k.plural} with AI: ${err.message}`);
  } finally {
    discoveryDraftRunning[kind] = false;
  }
}

/** Says why AI drafting didn't happen and points to the template route, which doesn't need an AI model. */
async function discoveryDraftFallback(kind, reason) {
  const k = DiscoveryAI.KINDS[kind];
  const empty = (caseData[kind] || []).length === 0;
  const choice = await openDialog({
    title: "AI draft isn't available",
    message: empty
      ? `${reason}\n\nYou can still start from the standard ${k.plural}, or write your own and create the document as usual.`
      : `${reason}\n\nThe ${k.plural} you have still work: edit them in the list and create the document as usual.`,
    actions: empty
      ? [{ label: "Close", value: "cancel" }, { label: `Add standard ${k.plural}`, value: "standard", variant: "primary" }]
      : [{ label: "Close", value: "cancel", variant: "primary" }]
  });
  if (choice === "standard") addStandardDiscoveryItems(kind);
}

// --- Review dialog -----------------------------------------------------------------------------

function draftCardHtml(item, idx, noun) {
  return `
    <div class="ingest-change">
      <input type="checkbox" data-draft="${idx}" aria-label="Add this ${esc(noun)}" checked>
      <div class="ingest-body">
        <span class="ingest-title"><strong>${esc(item.targetLabel)}</strong></span>
        <textarea class="field-input" rows="3" data-text="${idx}" aria-label="Text of the ${esc(noun)}">${esc(item.text)}</textarea>
        ${item.reason ? `<span class="ingest-reason">${esc(item.reason)}</span>` : ""}
      </div>
    </div>`;
}

/**
 * Lists every proposed item with a checkbox and an editable text box. Resolves with the number added after
 * "Add selected", or null if the review was closed without adding.
 */
async function reviewDraftedItems(kind, result) {
  const k = DiscoveryAI.KINDS[kind];
  const existing = caseData[kind].map(item => item.text);
  let limit = result.limit;

  const wrap = document.createElement("div");
  wrap.className = "ingest-review";
  wrap.innerHTML = `
    <p class="muted">${esc(result.items.length === 1 ? "1 item was proposed." : `${result.items.length} items were proposed.`)} Nothing is added until you choose Add selected. Edit any text first. Each item says what it is aimed at and why.</p>
    ${result.duplicates.length ? `<p class="muted">${result.duplicates.length} ${result.duplicates.length === 1 ? "proposal was" : "proposals were"} left out because the list already has ${result.duplicates.length === 1 ? "it" : "them"}.</p>` : ""}
    ${limit === null ? "" : `
      <label class="ingest-limit">
        <span class="field-label">Limit for this case</span>
        <input type="number" min="1" step="1" class="field-input" data-limit value="${limit}">
      </label>`}
    <p class="ingest-warning" role="alert" data-cap hidden></p>
    <div class="ingest-toolbar">
      <button type="button" class="btn-action" data-draft-all="all">Select all</button>
      <button type="button" class="btn-action" data-draft-all="none">Select none</button>
      <span class="muted ingest-count" aria-live="polite"></span>
    </div>
    <div class="ingest-list">
      ${result.items.map((item, idx) => draftCardHtml(item, idx, k.noun)).join("")}
    </div>
  `;

  const boxes = [...wrap.querySelectorAll("input[data-draft]")];
  const texts = [...wrap.querySelectorAll("textarea[data-text]")];
  const counter = wrap.querySelector(".ingest-count");
  const capEl = wrap.querySelector("[data-cap]");
  const limitEl = wrap.querySelector("[data-limit]");

  const selectedTexts = () => boxes.map((b, i) => (b.checked ? texts[i].value.trim() : "")).filter(Boolean);
  const update = () => {
    const selected = selectedTexts();
    counter.textContent = `${selected.length} of ${boxes.length} selected`;
    if (limit === null) return;
    const status = DiscoveryAI.capStatus({ existing, adding: selected, limit });
    capEl.hidden = !status.over;
    capEl.textContent = status.over
      ? `These would bring the list to ${status.total} against a limit of ${limit}. The count includes lettered subparts. Federal courts cap interrogatories at 25 (FRCP 33) and states differ, so change the limit above if yours does.`
      : "";
  };

  boxes.forEach(box => box.addEventListener("change", update));
  texts.forEach(box => box.addEventListener("input", update));
  wrap.querySelectorAll("[data-draft-all]").forEach(btn => btn.addEventListener("click", () => {
    boxes.forEach(b => { b.checked = btn.dataset.draftAll === "all"; });
    update();
  }));
  if (limitEl) {
    limitEl.addEventListener("input", () => {
      const n = Number(limitEl.value);
      limit = Number.isInteger(n) && n > 0 ? n : DiscoveryAI.KINDS[kind].defaultLimit;
      update();
    });
    limitEl.addEventListener("keydown", e => { if (e.key === "Enter") e.preventDefault(); });
  }
  update();

  const choice = await openDialog({
    title: `AI draft: ${k.plural}`,
    content: wrap,
    actions: [
      { label: "Cancel", value: "cancel" },
      { label: "Add selected", value: "add", variant: "primary" }
    ]
  });
  if (choice !== "add") return null;

  if (limit !== null) DiscoveryAI.setLimit(caseData, kind, limit);
  const { added, skipped } = DiscoveryAI.addItems(caseData, kind, selectedTexts(), newDiscoveryId);
  if (skipped) notify(`${skipped} selected ${skipped === 1 ? "item was" : "items were"} skipped because ${skipped === 1 ? "it was" : "they were"} empty or already in the list.`, "info");
  refreshDiscoverySet(kind);
  return added;
}
