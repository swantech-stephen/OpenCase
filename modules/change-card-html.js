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

  const c = change.check;
  const checkHtml = !c ? "" : c.failed ? `<span class="ingest-check is-failed">${esc(c.why)}</span>`
    : c.agreed ? `<span class="ingest-check is-agreed" title="${esc(c.model ? `Checked by ${c.model}` : "")}">✓ Confirmed by 2 models</span>`
    : `<span class="ingest-check is-disagreed"><strong>${c.picked ? "You picked the second reading. The first said:" : `The second reading disagrees. ${esc(c.why)}`}</strong>
        ${c.other && c.other.found ? `<span class="ingest-other">${c.other.status ? `${statusBadge(c.other.status)} ` : ""}“${esc(c.other.response)}” <cite>${esc(c.other.page)}</cite></span>
          ${!c.picked && change.kind === "timeline" ? `<button type="button" class="btn btn-sm" data-use-other="${idx}">Use this reading instead</button>` : ""}` : ""}
        <span class="muted">Check the page before you accept${c.model ? ` · checked by ${esc(c.model)}` : ""}.</span></span>`;
  const checked = !change.overwrites && (change.quoteFound || !change.quote) && !(c && !c.agreed && !c.failed && !c.picked);
  return `
    <label class="ingest-change">
      <input type="checkbox" data-change="${idx}" ${checked ? "checked" : ""}>
      <span class="ingest-body">
        <span class="ingest-title"><strong>${esc(change.label)}</strong> ${esc(change.subject)}</span>
        ${rows}
        ${change.kind === "count" && change.quote ? `<blockquote class="ingest-quote">“${esc(change.quote)}”${change.page ? ` <cite>Answer, Pg ${change.page}</cite>` : ""}</blockquote>` : ""}
        ${checkHtml}
        ${flags.map(flag => `<span class="ingest-flag">${esc(flag)}</span>`).join("")}
      </span>
    </label>`;
}
