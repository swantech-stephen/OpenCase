// Function Module: clerkCaseChangeCardHtml
/** One proposed case-detail change in the review: a checkbox, current vs. from the clerk filing, the quote and its document. */
window.clerkCaseChangeCardHtml = function clerkCaseChangeCardHtml(change, idx) {
  const flags = [];
  if (change.overwrites) flags.push("Replaces a value you already have.");
  if (change.quote && !change.quoteFound) flags.push("This quote wasn't found in the document's text. Check it before accepting.");
  if (change.alternatives.length) {
    flags.push(`Other filings say ${change.alternatives.map(a => `“${a.value}” (${a.docName}${a.page ? `, Pg ${a.page}` : ""})`).join("; ")}.`);
  }
  const sourceLabel = { rules: "Found by rules", both: "Found by rules, confirmed by AI", ai: "Found by AI" }[change.source] || "";
  const multiline = (text) => esc(text).replace(/\n/g, "<br>");
  return `
    <label class="ingest-change">
      <input type="checkbox" data-case-change="${idx}" ${change.quoteFound ? "checked" : ""}>
      <span class="ingest-body">
        <span class="ingest-title"><strong>${esc(change.label)}</strong></span>
        <span class="ingest-row"><span class="ingest-field">Case now</span>
          <span class="ingest-values">${change.from ? `<span class="ingest-was">${multiline(change.from)}</span>` : `<span class="muted">(empty)</span>`}</span>
        </span>
        <span class="ingest-row"><span class="ingest-field">${change.docName === "Complaint" ? "Complaint" : "Clerk filing"}</span>
          <span class="ingest-values"><span class="ingest-now">${multiline(change.to)}</span></span>
        </span>
        <span class="muted">From ${esc(change.docName || "a clerk document")}${change.page ? `, Pg ${change.page}` : ""}${sourceLabel ? ` · ${esc(sourceLabel)}` : ""}</span>
        ${change.quote ? `<blockquote class="ingest-quote">“${esc(change.quote)}”</blockquote>` : ""}
        ${flags.map(flag => `<span class="ingest-flag">${esc(flag)}</span>`).join("")}
      </span>
    </label>`;
}
