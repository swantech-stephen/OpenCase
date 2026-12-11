// Function Module: reviewSuggestedResponses
/**
 * Lists every proposed response with a checkbox, a status and an editable text box. Resolves with the number
 * written after "Add selected", or null if the review was closed without adding.
 */
window.reviewSuggestedResponses = async function reviewSuggestedResponses(kind, result, { title = "" } = {}) {
  const k = DiscoveryResponse.KINDS[kind];
  const statusLabel = (status) => kind === "admissions" ? TIMELINE_STATUS_LABELS[status] : PartySide.discoveryStatusLabel(kind, status);
  const statusOptions = (selected) => k.statuses
    .map(status => `<option value="${status}" ${status === selected ? "selected" : ""}>${esc(statusLabel(status))}</option>`)
    .join("");
  const noTags = (text) => text.replace(/#\[([^\]]*)\]/g, "($1)");

  const wrap = document.createElement("div");
  wrap.className = "ingest-review";
  wrap.innerHTML = `
    <p class="muted">${esc(result.items.length === 1 ? "1 response was proposed." : `${result.items.length} responses were proposed.`)} Nothing is added until you choose Add selected. Check each one against the case and edit it first. ${result.items.some(i => i.source) ? "Where each came from is under it." : "Requests the AI could not support from the case are left for you."}</p>
    <div class="ingest-toolbar">
      <button type="button" class="btn-action" data-draft-all="all">Select all</button>
      <button type="button" class="btn-action" data-draft-all="none">Select none</button>
      <span class="muted ingest-count" aria-live="polite"></span>
    </div>
    <div class="ingest-list">
      ${result.items.map((item, idx) => `
        <div class="ingest-change">
          <input type="checkbox" data-pick="${idx}" aria-label="Add the response to ${esc(k.itemLabel)} No. ${item.number}" checked>
          <div class="ingest-body">
            <span class="ingest-title"><strong>${esc(k.itemLabel)} No. ${item.number}</strong></span>
            <blockquote class="ingest-quote">${esc(noTags(item.request))}</blockquote>
            <select class="field-input" data-status="${idx}" aria-label="Status of the response to ${esc(k.itemLabel)} No. ${item.number}">${statusOptions(item.status)}</select>
            <textarea class="field-input" rows="3" data-text="${idx}" aria-label="Response to ${esc(k.itemLabel)} No. ${item.number}">${esc(item.response)}</textarea>
            ${item.reason ? `<span class="ingest-reason">${esc(item.reason)}</span>` : ""}
            ${item.source ? `<span class="ingest-reason">From ${esc(item.source)}</span>` : ""}
            ${item.unknownExhibits.length ? `<span class="ingest-flag">Cites ${esc(item.unknownExhibits.join(", "))}, which ${item.unknownExhibits.length === 1 ? "is" : "are"} not in the case. Fix or remove it.</span>` : ""}
          </div>
        </div>`).join("")}
    </div>
  `;

  const boxes = [...wrap.querySelectorAll("input[data-pick]")];
  const statuses = [...wrap.querySelectorAll("select[data-status]")];
  const texts = [...wrap.querySelectorAll("textarea[data-text]")];
  const counter = wrap.querySelector(".ingest-count");
  const update = () => { counter.textContent = `${boxes.filter(b => b.checked).length} of ${boxes.length} selected`; };
  boxes.forEach(box => box.addEventListener("change", update));
  wrap.querySelectorAll("[data-draft-all]").forEach(btn => btn.addEventListener("click", () => {
    boxes.forEach(b => { b.checked = btn.dataset.draftAll === "all"; });
    update();
  }));
  update();

  const choice = await openDialog({
    title: title || `Suggested responses: ${k.plural}`,
    content: wrap,
    actions: [
      { label: "Cancel", value: "cancel" },
      { label: "Add selected", value: "add", variant: "primary" }
    ]
  });
  if (choice !== "add") return null;

  const picks = result.items
    .map((item, idx) => ({ index: item.index, request: item.request, status: statuses[idx].value, response: texts[idx].value.trim(), source: item.sourceRef || "", keep: boxes[idx].checked }))
    .filter(pick => pick.keep);
  const { applied, skipped } = ResponseAI.applySuggestions(caseData, kind, picks);
  if (skipped) notify(`${skipped} selected ${skipped === 1 ? "response was" : "responses were"} skipped because ${skipped === 1 ? "it was" : "they were"} empty or the item has changed.`, "info");
  renderAll();
  return applied;
}
