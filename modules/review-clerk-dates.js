// Function Module: reviewClerkDates
/**
 * Lists every proposed calendar event with a checkbox and editable fields. Resolves with the events the user
 * kept (as edited), or null if the review was closed without adding.
 * @param {object[]} proposals from ClerkDatesAI.toProposals
 * @param {{doc: object, docType: string, warnings: string[]}} context
 */
window.reviewClerkDates = async function reviewClerkDates(proposals, { doc, docType = "", warnings = [] }) {
  const name = doc.name || doc.id || "this document";
  const wrap = document.createElement("div");
  wrap.className = "ingest-review";
  wrap.innerHTML = `
    <p class="muted">${esc(proposals.length === 1 ? "1 date was found" : `${proposals.length} dates were found`)} in ${esc(name)}${docType && docType !== "Other" ? ` (${esc(docType)})` : ""}. Nothing is added to the calendar until you choose Add selected. Edit any field first. Events already on the calendar start unchecked.</p>
    ${warnings.map(w => `<p class="ingest-warning" role="alert">${esc(w)}</p>`).join("")}
    <div class="ingest-toolbar">
      <button type="button" class="btn-action" data-clerk-all="all">Select all</button>
      <button type="button" class="btn-action" data-clerk-all="none">Select none</button>
      <span class="muted ingest-count" aria-live="polite"></span>
    </div>
    <div class="ingest-list">
      ${proposals.map((proposal, idx) => clerkDateCardHtml(proposal, idx)).join("")}
    </div>
  `;

  const boxes = [...wrap.querySelectorAll("input[data-clerk-date]")];
  const cards = [...wrap.querySelectorAll(".clerk-date-card")];
  const counter = wrap.querySelector(".ingest-count");
  const update = () => {
    counter.textContent = `${boxes.filter(b => b.checked).length} of ${boxes.length} selected`;
  };
  boxes.forEach(box => box.addEventListener("change", update));
  wrap.querySelectorAll("[data-clerk-all]").forEach(btn => btn.addEventListener("click", () => {
    boxes.forEach(b => { b.checked = btn.dataset.clerkAll === "all"; });
    update();
  }));
  // Enter in a field shouldn't close the dialog
  wrap.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.matches("input")) e.preventDefault(); });
  update();

  const readCard = (idx) => {
    const value = (field) => cards[idx].querySelector(`[data-f="${field}"]`).value.trim();
    return { ...proposals[idx], title: value("title"), date: value("date"), time: value("time"), type: value("type"), location: value("location") };
  };

  // A checked card with no title or a missing date can't be added: say so and keep the dialog open
  let kept = null;
  for (;;) {
    const choice = await openDialog({
      title: "Add dates to the calendar",
      content: wrap,
      actions: [
        { label: "Cancel", value: "cancel" },
        { label: "Add selected", value: "add", variant: "primary" }
      ]
    });
    if (choice !== "add") return null;
    kept = boxes.map((b, idx) => (b.checked ? readCard(idx) : null)).filter(Boolean);
    const invalid = kept.find(p => !p.title || !ClerkDates.isIsoDate(p.date));
    if (!invalid) return kept;
    notify(`"${invalid.title || "An event"}" needs a title and a valid date before it can be added.`, "error");
  }
}
