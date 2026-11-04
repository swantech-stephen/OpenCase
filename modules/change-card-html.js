// Function Module: changeCardHtml
window.changeCardHtml = function changeCardHtml(change, idx) {
  const flags = [];
  if (change.overwrites) flags.push(`Replaces a value you already have`);
  if (!change.quoteFound && change.quote) flags.push(`This quote wasn't found in the answer's text. Check it before accepting.`);
  if (change.alternatives.length) {
    flags.push(`Another part of the answer says ${change.alternatives.map(a => `${TIMELINE_STATUS_LABELS[a.status] || a.status}${a.page ? ` (Pg ${a.page})` : ""}`).join(", ")}.`);
  }

  let rows;
  if (change.kind === "timeline") {
    const statusChanged = change.fromStatus !== change.toStatus;
    rows = `
      <div class="ingest-row"><span class="ingest-field">Position</span>
        ${statusChanged ? `${statusBadge(change.fromStatus)} <span aria-label="changes to">→</span> ${statusBadge(change.toStatus)}` : `${statusBadge(change.toStatus)} <span class="muted">no change</span>`}
      </div>
      <div class="ingest-row"><span class="ingest-field">Note</span>
        <span class="ingest-values">
          ${valueWas(change.fromResponse)}
          <span aria-label="changes to">→</span>
          <span class="ingest-now">${esc(change.toResponse)}</span>
        </span>
      </div>`;
  } else {
    rows = `
      <div class="ingest-row"><span class="ingest-field">Answer</span>
        <span class="ingest-values">
          ${valueWas(change.fromAnswer)}
          <span aria-label="changes to">→</span>
          <span class="ingest-now">${esc(change.toAnswer)}</span>
        </span>
      </div>`;
  }

  const checked = !change.overwrites && (change.quoteFound || !change.quote);
  return `
    <label class="ingest-change">
      <input type="checkbox" data-change="${idx}" ${checked ? "checked" : ""}>
      <span class="ingest-body">
        <span class="ingest-title"><strong>${esc(change.label)}</strong> ${esc(change.subject)}</span>
        ${rows}
        ${change.kind === "count" && change.quote ? `<blockquote class="ingest-quote">“${esc(change.quote)}”${change.page ? ` <cite>Answer, Pg ${change.page}</cite>` : ""}</blockquote>` : ""}
        ${flags.map(flag => `<span class="ingest-flag">${esc(flag)}</span>`).join("")}
      </span>
    </label>`;
}
