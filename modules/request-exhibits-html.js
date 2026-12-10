// Function Module: requestExhibitsHtml — the exhibits linked to one of their requests for production, as exhibit
// tags on the request's row in the discovery list ("Produced: [Exhibit 1, Pg 2–3] [Exhibit 4]"). A tag opens
// that exhibit (at its first produced page). Suggestions still waiting for you are counted, with a link to review.
window.requestExhibitsHtml = function requestExhibitsHtml(index) {
  const request = ProductionExport.requests(caseData).find(r => r.index === index);
  if (!request) return "";
  const byKey = new Map(CaseDocs.exhibits(caseData).filter(ex => ex && ex.uid).map(ex => [ex.uid, ex]));
  const tags = request.exhibits.map(key => {
    const ex = byKey.get(key);
    if (!ex) return "";
    const pages = request.pages[key];
    const label = pages && pages.length ? `${ex.id}, Pg ${ProductionExport.pagesText(pages)}` : ex.id;
    const ref = pages && pages.length ? `${ex.id}, Pg ${pages[0]}` : ex.id;
    return `<button type="button" class="exhibit-tag" data-ref="${esc(ref)}" onclick="goToExhibitRef(this.dataset.ref)" title="Show ${esc(label)}">${icon("tag")}${esc(label)}</button>`;
  }).filter(Boolean);
  const waiting = request.suggestions.filter(s => byKey.has(s.key)).length;
  const label = `RFP ${request.number}`;
  return `<div class="request-exhibits">
    <strong>Produced:</strong> ${tags.length ? tags.join(" ") : `<span class="request-exhibits-none">nothing linked yet</span>`}
    ${waiting ? `<button type="button" class="btn-link request-exhibits-review" onclick="linkEvidenceToRequest(${index})">${waiting} suggested · review</button>` : ""}
    <span class="request-exhibits-actions">
      <button type="button" class="btn-action btn-link-evidence" onclick="linkEvidenceToRequest(${index})" title="Choose the exhibits that answer ${label}">${icon("tag")} Link evidence</button>
      <button type="button" class="btn-action btn-suggest-evidence" onclick="suggestEvidenceForRequest(${index})" title="Ask the agent to suggest the exhibits that answer ${label}">${icon("search")} Suggest evidence</button>
    </span>
  </div>`;
};
