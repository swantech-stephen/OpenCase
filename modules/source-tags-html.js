// Function Module: sourceTagsHtml
/**
 * Where an item's text and response came from, as clickable page references: "Source: Complaint, Pg 3 ·
 * Response from: Answer, Pg 10". Set by complaint ingest, discovery ingest, reading the answer, Find response, and the
 * agent's add_discovery_request and suggest_responses.
 */
window.sourceTagsHtml = function sourceTagsHtml(item) {
  if (!item || typeof item !== "object") return "";
  const parts = [];
  const para = Number(item.complaintParagraph);
  if (item.requestSource) parts.push(`<span>Source: ${exhibitTagHtml(item.requestSource)}${para > 0 ? ` <span class="muted">¶${para}</span>` : ""}</span>`);
  else if (para > 0) parts.push(`<span class="muted">Complaint ¶${para}</span>`);
  if (item.responseSource) parts.push(`<span>Response from: ${exhibitTagHtml(item.responseSource)}</span>`);
  return parts.length ? `<div class="item-sources">${parts.join(`<span class="muted" aria-hidden="true">·</span>`)}</div>` : "";
};
