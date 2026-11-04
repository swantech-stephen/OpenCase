// Function Module: reviewDraftedItems
/**
 * Lists every proposed item with a checkbox and an editable text box. Resolves with the number added after
 * "Add selected", or null if the review was closed without adding.
 */
window.reviewDraftedItems = async function reviewDraftedItems(kind, result) {
  const k = DiscoveryAI.KINDS[kind];
  const existing = PartySide.filterBySide(caseData[kind], "ours", caseData.partyRole).map(item => item.text);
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
