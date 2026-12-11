// Function Module: reviewComplaint
/**
 * The complaint ingest review: case details, counts and facts, each with a checkbox. Resolves with
 * { details: [change ids], proposals: [proposal ids] } on apply, or null when closed.
 */
window.reviewComplaint = async function reviewComplaint({ proposals, details, warnings, paragraphCount }) {
  const facts = proposals.filter(p => p.kind === "fact");
  const counts = proposals.filter(p => p.kind === "count");
  const card = p => `
    <label class="ingest-change">
      <input type="checkbox" data-complaint-proposal="${esc(p.id)}" ${p.selected ? "checked" : ""}>
      <span class="ingest-body">
        <span class="ingest-title"><strong>${p.kind === "count" ? esc(p.title) : `Complaint ¶${p.paragraph}`}</strong>
          <span class="muted">${p.kind === "count" ? `¶${p.from}–${p.to} · add as a count` : p.action === "link" ? "already in the chronology: mark it with this paragraph" : `add to the chronology${p.date ? ` · ${esc(p.date)}` : ""}`}</span></span>
        ${p.action === "link" ? `<span class="ingest-row"><span class="ingest-field">Case now</span><span class="ingest-values"><span class="ingest-was">${esc(p.existing)}</span></span></span>` : ""}
        <blockquote class="ingest-quote">“${esc(p.text)}”</blockquote>
        <span class="muted">Source: ${esc(p.source)}</span>
      </span>
    </label>`;

  const wrap = document.createElement("div");
  wrap.className = "ingest-review";
  wrap.innerHTML = `
    <p class="muted">Found ${paragraphCount} numbered paragraph${paragraphCount === 1 ? "" : "s"}. Each fact is copied word for word and marked with its paragraph, so the answer's responses ("Defendant denies Paragraph 12") can be matched to it. Nothing changes until you apply.</p>
    ${warnings.map(w => `<p class="ingest-warning" role="alert">${esc(w)}</p>`).join("")}
    <div class="ingest-toolbar">
      <button type="button" class="btn-action" data-ingest="all">Accept all</button>
      <button type="button" class="btn-action" data-ingest="none">Reject all</button>
      <span class="muted ingest-count" aria-live="polite"></span>
    </div>
    <div class="ingest-list">
      ${details.length ? `<h4>Case details</h4>${details.map((c, i) => clerkCaseChangeCardHtml(c, i)).join("")}` : ""}
      ${counts.length ? `<h4>Counts (${counts.length})</h4>${counts.map(card).join("")}` : ""}
      ${facts.length ? `<h4>Facts (${facts.length})</h4>${facts.map(card).join("")}` : ""}
    </div>`;

  const boxes = [...wrap.querySelectorAll("input[data-complaint-proposal], input[data-case-change]")];
  const counter = wrap.querySelector(".ingest-count");
  const update = () => { counter.textContent = `${boxes.filter(b => b.checked).length} of ${boxes.length} selected`; };
  boxes.forEach(b => b.addEventListener("change", update));
  wrap.querySelector('[data-ingest="all"]').addEventListener("click", () => { boxes.forEach(b => { b.checked = true; }); update(); });
  wrap.querySelector('[data-ingest="none"]').addEventListener("click", () => { boxes.forEach(b => { b.checked = false; }); update(); });
  update();

  const choice = await openDialog({
    title: "Build the case from the complaint",
    content: wrap,
    actions: [
      { label: "Cancel", value: "cancel" },
      { label: "Apply selected", value: "apply", variant: "primary" }
    ]
  });
  if (choice !== "apply") return null;
  return {
    proposals: boxes.filter(b => b.checked && b.dataset.complaintProposal).map(b => b.dataset.complaintProposal),
    details: boxes.filter(b => b.checked && b.dataset.caseChange !== undefined).map(b => details[Number(b.dataset.caseChange)].id)
  };
};
