// Function Module: reviewClerkCaseChanges
/**
 * Lists every proposed case-detail change with a checkbox. Resolves with the number written after "Apply selected
 * changes", or null if the review was closed without applying.
 */
window.reviewClerkCaseChanges = async function reviewClerkCaseChanges(changes, warnings, docCount) {
  const wrap = document.createElement("div");
  wrap.className = "ingest-review";
  wrap.innerHTML = `
    <p class="muted">Read ${docCount} clerk document${docCount === 1 ? "" : "s"}. The clerk's filings are treated as the source of truth, but nothing is changed until you apply. Uncheck any change you don't want.</p>
    ${warnings.map(w => `<p class="ingest-warning" role="alert">${esc(w)}</p>`).join("")}
    <div class="ingest-toolbar">
      <button type="button" class="btn-action" data-ingest="all">Accept all</button>
      <button type="button" class="btn-action" data-ingest="none">Reject all</button>
      <span class="muted ingest-count" aria-live="polite"></span>
    </div>
    <div class="ingest-list">
      ${changes.map((change, idx) => clerkCaseChangeCardHtml(change, idx)).join("")}
    </div>
  `;

  const boxes = [...wrap.querySelectorAll("input[data-case-change]")];
  const counter = wrap.querySelector(".ingest-count");
  const updateCount = () => { counter.textContent = `${boxes.filter(b => b.checked).length} of ${boxes.length} selected`; };
  boxes.forEach(box => box.addEventListener("change", updateCount));
  wrap.querySelector('[data-ingest="all"]').addEventListener("click", () => { boxes.forEach(b => { b.checked = true; }); updateCount(); });
  wrap.querySelector('[data-ingest="none"]').addEventListener("click", () => { boxes.forEach(b => { b.checked = false; }); updateCount(); });
  updateCount();

  const choice = await openDialog({
    title: "Sync case details from clerk filings",
    content: wrap,
    actions: [
      { label: "Cancel", value: "cancel" },
      { label: "Apply selected changes", value: "apply", variant: "primary" }
    ]
  });
  if (choice !== "apply") return null;

  const acceptedIds = boxes.filter(b => b.checked).map(b => changes[Number(b.dataset.caseChange)].id);
  return ClerkCaseDetails.applyChanges(caseData, changes, acceptedIds);
}
