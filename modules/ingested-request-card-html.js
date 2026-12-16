// Function Module: ingestedRequestCardHtml
/**
 * One request found in a discovery document, in the ingest review: a checkbox, its kind, the editable text,
 * the response the document gives (when it gives one), and anything the user should check before adding it.
 */
const clipText = (text, max) => { const t = String(text || ""); return t.length > max ? `${t.slice(0, max - 1)}…` : t; };

window.ingestedRequestCardHtml = function ingestedRequestCardHtml(proposal, idx, docIdx) {
  const flags = [];
  if (proposal.action === "respond") flags.push("The case already has this request with no response. Selecting it fills in the response from this document, without adding a second copy.");
  else if (proposal.action === "replace") flags.push(`The case already has this request with a different response: "${clipText(proposal.currentResponse, 140)}". Selecting it replaces that with the response from this document.`);
  else if (proposal.duplicateOf) flags.push(`The case already has ${proposal.sameNumber ? "a request with this number" : "this request"}: "${clipText(proposal.duplicateOf, 140)}". Left unchecked. Select it to replace the case's copy with this one${String(proposal.response || "").trim() ? ", response included" : ""}.`);
  if (proposal.unmatched) flags.push(`This document gives only the response to No. ${proposal.number}, and the case has no request with that number from that side to fill in. Ingest the requests first, or type the request's text here and select it to add both.`);
  if (proposal.textFound === false) flags.push("This wording isn't in the document word for word. Check it against the page before adding.");

  const c = proposal.check;
  const checkHtml = !c ? "" : c.failed ? `<span class="ingest-check is-failed">${esc(c.why)}</span>`
    : c.agreed ? `<span class="ingest-check is-agreed" title="${esc(c.model ? `Checked by ${c.model}` : "")}">✓ Confirmed by 2 models</span>`
    : `<span class="ingest-check is-disagreed"><strong>The second reading disagrees. ${esc(c.why)}</strong>
        ${c.other && c.other.found ? `<span class="ingest-other">“${esc(clipText(c.other.text, 400))}”${c.other.response ? ` Response: “${esc(clipText(c.other.response, 300))}”` : ""} <cite>${esc(c.other.page)}</cite></span>
          <button type="button" class="btn btn-sm" data-use-other="${idx}">Use this reading instead</button>` : ""}
        <span class="muted">Check the page before you add it${c.model ? ` · checked by ${esc(c.model)}` : ""}.</span></span>`;
  const sourceLabel = { rules: "Found by its numbering", both: "Found by its numbering, confirmed by AI", ai: "Found by AI" }[proposal.source] || "";
  const kindOptions = DiscoveryIngest.KIND_NAMES
    .map(kind => `<option value="${kind}" ${kind === proposal.kind ? "selected" : ""}>${esc(DiscoveryIngest.KINDS[kind].label)}</option>`)
    .join("");
  const noun = DiscoveryIngest.KINDS[proposal.kind].noun;
  const number = proposal.number ? `No. ${proposal.number}` : "No number";
  const pageLabel = `${proposal.docLabel || "Document"}, Pg ${proposal.page}`;

  return `
    <div class="ingest-change ingested-request">
      <input type="checkbox" data-ingest="${idx}" aria-label="Add ${esc(noun)} ${esc(number)}" ${proposal.selected ? "checked" : ""}>
      <div class="ingest-body">
        <div class="ingested-request-head">
          <strong>${esc(number)}</strong>
          <select class="field-input" data-f="kind" aria-label="Kind of request" ${proposal.action !== "add" ? "disabled" : ""}>${kindOptions}</select>
          ${proposal.page ? `<button type="button" class="btn-action" onclick="openPageViewer('discovery', ${docIdx}, ${proposal.page - 1}, this)" title="View ${esc(pageLabel)}" aria-haspopup="dialog">Pg ${proposal.page}</button>` : ""}
          ${sourceLabel ? `<span class="muted ingested-request-source">${esc(sourceLabel)}</span>` : ""}
        </div>
        <textarea class="field-input" rows="3" data-f="text" aria-label="Text of the ${esc(noun)}" ${proposal.action !== "add" ? "readonly" : ""}>${esc(proposal.text)}</textarea>
        ${proposal.response ? `
          <label class="field-label" for="ingest-response-${idx}">Response in the document</label>
          <textarea id="ingest-response-${idx}" class="field-input" rows="2" data-f="response">${esc(proposal.response)}</textarea>` : ""}
        ${checkHtml}
        ${flags.map(flag => `<span class="ingest-flag">${esc(flag)}</span>`).join("")}
      </div>
    </div>`;
}
