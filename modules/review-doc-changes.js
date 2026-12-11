// Function Module: reviewDocumentChanges (aliased to reviewAnswerChanges for backward compatibility)
/**
 * Lists every proposed change with a checkbox. Resolves with the number written after applying,
 * or null if the review was closed without applying.
 */
window.reviewDocumentChanges = async function reviewDocumentChanges(changes, warnings, pageCount, opts = {}) {
  const isDiscovery =
    String(opts.docType || "").toLowerCase() === "discovery" ||
    changes.some(c => c.kind === "discovery");

  const ingest = window.DocIngest || window.AnswerIngest;
  const wrap = document.createElement("div");
  wrap.className = "ingest-review";

  const indexed = changes.map((c, i) => [c, i]);
  const groups = isDiscovery
    ? [
        ["Interrogatories", indexed.filter(([c]) => c.kind === "discovery" && c.discoveryKind === "rog")],
        ["Requests for Production", indexed.filter(([c]) => c.kind === "discovery" && c.discoveryKind === "rfp")],
        ["Requests for Admission", indexed.filter(([c]) => c.kind === "discovery" && c.discoveryKind === "rfa")]
      ].filter(([, list]) => list.length)
    : [
        ["Timeline", indexed.filter(([c]) => c.kind === "timeline")],
        ["Counts", indexed.filter(([c]) => c.kind === "count")]
      ].filter(([, list]) => list.length);

  // Pull any extracted Definitions/Instructions attached to the discovery changes
  const definitions = isDiscovery
    ? [...new Set(changes.flatMap(c => c.definitions || []))]
    : [];

  const introText = isDiscovery
    ? `Read ${pageCount} page${pageCount === 1 ? "" : "s"}. Nothing is added until you import. Requests that replace existing items start unchecked.`
    : `Read ${pageCount} page${pageCount === 1 ? "" : "s"}. Nothing is changed until you apply. Items that replace something you already entered start unchecked.`;

  const definitionsHtml = definitions.length
    ? `<details class="ingest-definitions" style="margin-bottom: 0.75rem;">
         <summary class="muted" style="cursor: pointer;">Extracted Definitions &amp; Instructions (${definitions.length})</summary>
         <ul style="margin: 0.5rem 0 0 1.25rem;">${definitions.map(d => `<li>${esc(d)}</li>`).join("")}</ul>
       </details>`
    : "";

  wrap.innerHTML = `
    <p class="muted">${introText}</p>
    ${warnings.map(w => `<p class="ingest-warning" role="alert">${esc(w)}</p>`).join("")}
    ${definitionsHtml}
    <div class="ingest-toolbar">
      <button type="button" class="btn-action" data-ingest="all">Accept all</button>
      <button type="button" class="btn-action" data-ingest="none">Reject all</button>
      <span class="muted ingest-count" aria-live="polite"></span>
    </div>
    <div class="ingest-list">
      ${groups.map(([name, list]) => `
        <h3 class="ingest-group">${name}</h3>
        ${list.map(([change, idx]) => changeCardHtml(change, idx)).join("")}
      `).join("")}
    </div>
  `;

  const boxes = [...wrap.querySelectorAll("input[data-change]")];
  const counter = wrap.querySelector(".ingest-count");
  const updateCount = () => {
    const n = boxes.filter(b => b.checked).length;
    counter.textContent = `${n} of ${boxes.length} selected`;
  };
  boxes.forEach(box => box.addEventListener("change", updateCount));
  wrap.querySelector('[data-ingest="all"]').addEventListener("click", () => { boxes.forEach(b => { b.checked = true; }); updateCount(); });
  wrap.querySelector('[data-ingest="none"]').addEventListener("click", () => { boxes.forEach(b => { b.checked = false; }); updateCount(); });
  updateCount();

  const dialogTitle = isDiscovery
    ? `Import Discovery${opts.setName ? ` (${opts.setName})` : ""}`
    : "Update from the answer";

  const applyLabel = isDiscovery ? "Import selected requests" : "Apply selected changes";

  const choice = await openDialog({
    title: dialogTitle,
    content: wrap,
    actions: [
      { label: "Cancel", value: "cancel" },
      { label: applyLabel, value: "apply", variant: "primary" }
    ]
  });
  if (choice !== "apply") return null;

  const acceptedIds = boxes.filter(b => b.checked).map(b => changes[Number(b.dataset.change)].id);
  return ingest.applyChanges(caseData, changes, acceptedIds);
};

// The answer's own review is review-answer-changes.js (it writes through answer-ingest.js); don't alias over it.