// Function Module: draftCardHtml
// --- Review dialog -----------------------------------------------------------------------------

window.draftCardHtml = function draftCardHtml(item, idx, noun) {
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
