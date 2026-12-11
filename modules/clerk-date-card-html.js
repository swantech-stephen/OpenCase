// Function Module: clerkDateCardHtml
/** One proposed calendar event in the review: a checkbox, editable fields, how it was found, and the quote it came from. */
window.clerkDateCardHtml = function clerkDateCardHtml(proposal, idx) {
  const flags = [];
  if (proposal.duplicateOf) flags.push(`Already on the calendar as “${proposal.duplicateOf}”. Left unchecked. Select it to update that event with these details.`);
  if (proposal.quote && proposal.quoteFound === false) flags.push("This quote wasn't found in the document's text. Check it before adding.");
  const sourceLabel = { rules: "Found by date rules", both: "Found by date rules, confirmed by AI", ai: "Found by AI" }[proposal.source] || "";
  const id = (name) => `clerkDate-${idx}-${name}`;
  const field = (name, label, control, extra = "") => `
    <div class="clerk-date-field ${extra}"><label class="field-label" for="${id(name)}">${label}</label>${control}</div>`;

  return `
    <div class="ingest-change clerk-date-card">
      <input type="checkbox" data-clerk-date="${idx}" aria-label="Add ${esc(proposal.title)} to the calendar" ${proposal.selected ? "checked" : ""}>
      <div class="ingest-body">
        <div class="clerk-date-fields">
          ${field("title", "Title", `<input type="text" id="${id("title")}" class="field-input" data-f="title" value="${esc(proposal.title)}" maxlength="200">`, "is-wide")}
          ${field("date", "Date", `<input type="date" id="${id("date")}" class="field-input" data-f="date" value="${esc(proposal.date)}">`)}
          ${field("time", "Time", `<input type="time" id="${id("time")}" class="field-input" data-f="time" value="${esc(proposal.time || "")}">`)}
          ${field("type", "Type", `<select id="${id("type")}" class="field-input" data-f="type">${ClerkDates.TYPES.map(t => `<option value="${esc(t)}" ${t === proposal.type ? "selected" : ""}>${esc(t)}</option>`).join("")}</select>`)}
          ${field("location", "Location", `<input type="text" id="${id("location")}" class="field-input" data-f="location" value="${esc(proposal.location || "")}" maxlength="200" placeholder="Courtroom or address">`, "is-wide")}
        </div>
        ${proposal.quote ? `<blockquote class="ingest-quote">“${esc(proposal.quote)}”${proposal.page ? ` <cite>Pg ${proposal.page}</cite>` : ""}</blockquote>` : ""}
        ${proposal.notes ? `<span class="ingest-reason">${esc(proposal.notes)}</span>` : ""}
        ${flags.map(flag => `<span class="ingest-flag">${esc(flag)}</span>`).join("")}
        ${sourceLabel ? `<span class="muted clerk-date-source">${esc(sourceLabel)}</span>` : ""}
      </div>
    </div>`;
}
