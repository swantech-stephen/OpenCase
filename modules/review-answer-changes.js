// Function Module: reviewAnswerChanges
/**
 * Lists every proposed change with a checkbox. Resolves with the number written after "Apply selected changes",
 * or null if the review was closed without applying.
 */
window.reviewAnswerChanges = async function reviewAnswerChanges(changes, warnings, pageCount) {
  const wrap = document.createElement("div");
  wrap.className = "ingest-review";

  const groups = [
    ["Timeline", changes.map((c, i) => [c, i]).filter(([c]) => c.kind === "timeline")],
    ["Counts", changes.map((c, i) => [c, i]).filter(([c]) => c.kind === "count")]
  ].filter(([, list]) => list.length);

  wrap.innerHTML = `
    <p class="muted">Read ${pageCount} page${pageCount === 1 ? "" : "s"}. Nothing is changed until you apply. Items that replace something you already entered start unchecked.</p>
    ${warnings.map(w => `<p class="ingest-warning" role="alert">${esc(w)}</p>`).join("")}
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

  const allBoxes = () => [...wrap.querySelectorAll("input[data-change]")];
  const counter = wrap.querySelector(".ingest-count");
  const updateCount = () => {
    const boxes = allBoxes();
    const n = boxes.filter(b => b.checked).length;
    counter.textContent = `${n} of ${boxes.length} selected`;
  };
  wrap.addEventListener("change", ev => { if (ev.target.matches("input[data-change]")) updateCount(); });
  wrap.querySelector('[data-ingest="all"]').addEventListener("click", () => { allBoxes().forEach(b => { b.checked = true; }); updateCount(); });
  wrap.querySelector('[data-ingest="none"]').addEventListener("click", () => { allBoxes().forEach(b => { b.checked = false; }); updateCount(); });
  // A second reading that disagrees (#453): the person can take it instead of the first
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("[data-use-other]");
    if (!b) return;
    ev.preventDefault();
    const i = Number(b.dataset.useOther);
    changes[i] = AnswerIngest.useOtherReading(changes[i]);
    const card = b.closest(".ingest-change");
    card.outerHTML = changeCardHtml(changes[i], i);
    const box = wrap.querySelector(`input[data-change="${i}"]`);
    if (box) box.checked = true;
    updateCount();
  });
  updateCount();

  const choice = await openDialog({
    title: "Update from the answer",
    content: wrap,
    actions: [
      { label: "Cancel", value: "cancel" },
      { label: "Apply selected changes", value: "apply", variant: "primary" }
    ]
  });
  if (choice !== "apply") return null;

  const acceptedIds = allBoxes().filter(b => b.checked).map(b => changes[Number(b.dataset.change)].id);
  return AnswerIngest.applyChanges(caseData, changes, acceptedIds);
}
