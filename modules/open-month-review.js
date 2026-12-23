// Function Module: This month (#1383). Records → This month: one page for a month of the matter, built by
// MonthReview (month-review.js) from what is already kept. Step back and forward a month, copy it, or print it.

/** The month's page as HTML, used by the window and the printed copy */
window.monthReviewHtml = function monthReviewHtml(r) {
  const M = MonthReview, doc = t => MatterType.docLabel(caseData, t);
  const part = (title, body) => (body ? `<section class="mr-part"><h3>${esc(tr(title))}</h3>${body}</section>` : "");
  const rows = items => `<ul class="mr-list">${items.join("")}</ul>`;
  const day = d => `<span class="mr-day">${esc(M.pretty(d))}</span>`;
  return `
    ${r.empty ? `<p class="muted">${esc(tr("Nothing was kept for this month."))}</p>` : ""}
    ${part("Money", r.money.lines ? `<p class="mr-sums"><span><strong>${esc(M.money(r.money.out))}</strong> ${esc(tr("paid out"))}</span><span><strong>${esc(M.money(r.money.in))}</strong> ${esc(tr("deposited"))}</span>${r.money.billed ? `<span><strong>${esc(M.money(r.money.billed))}</strong> ${esc(tr("billed"))}</span>` : ""}</p>
      ${rows(r.money.biggest.map(b => `<li>${day(b.date)} ${esc(b.description)} <strong>${esc(M.money(b.amount))}</strong>${b.cite ? ` <span class="muted">${esc(doc(b.cite))}</span>` : ""}</li>`))}` : "")}
    ${part("Sales", r.sales.count ? `<p class="mr-sums"><span><strong>${esc(M.money(r.sales.total))}</strong> ${esc(tr("in {n} sales").replace("{n}", r.sales.count))}</span></p>` : "")}
    ${part("What happened", r.events.length ? rows(r.events.map(e => `<li>${day(e.date)} ${esc(e.text)}</li>`)) : "")}
    ${part("Notes", r.notes.count ? `<p class="muted">${esc(tr("{n} jotted down in Testify.").replace("{n}", r.notes.count))}</p>${rows(r.notes.first.map(n => `<li>${esc(n)}</li>`))}` : "")}
    ${part("Service and repairs", r.service.length ? rows(r.service.map(s => `<li>${day(s.date)} <strong>${esc(s.item)}</strong> ${esc(s.what)}${s.cost ? ` <strong>${esc(M.money(s.cost))}</strong>` : ""}</li>`)) : "")}
    ${part("Dates this month", r.passed.length ? rows(r.passed.map(p => `<li>${day(p.date)} ${esc(p.title)}${p.done ? ` <span class="mr-done">${esc(tr("done"))}</span>` : p.past ? ` <span class="mr-past">${esc(tr("past, not marked done"))}</span>` : ""}</li>`)) : "")}
    <section class="mr-part"><h3>${esc(tr("Coming in"))} ${esc(r.nextLabel)}</h3>${r.coming.length ? rows(r.coming.map(p => `<li>${day(p.date)} ${esc(p.title)}</li>`)) : `<p class="muted">${esc(tr("Nothing is due."))}</p>`}</section>
    ${part("Needs a look now", r.look.length ? rows(r.look.map(l => `<li><strong>${esc(l.area)}</strong> ${esc(l.first)}${l.count > 1 ? ` <span class="muted">${esc(tr("and {n} more").replace("{n}", l.count - 1))}</span>` : ""}</li>`)) : "")}`;
};

/** The month in a new window, to print or save as a PDF */
window.printMonthReview = function printMonthReview(month) {
  const r = MonthReview.build(caseData, { month, farm: MatterType.of(caseData) === "farm" });
  const w = window.open("", "_blank");
  if (!w) return notify(tr("Allow pop-ups to print the month."), "error");
  const name = MatterType.nameOf(caseData) || "";
  w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(r.label)}</title><style>
    body { font-family: Georgia, serif; font-size: 11pt; line-height: 1.4; margin: 0.6in; color: #111; }
    h1 { font-size: 16pt; margin: 0 0 2px; } h3 { font-size: 11.5pt; margin: 12px 0 3px; border-bottom: 1px solid #999; }
    ul { margin: 0; padding-left: 0; list-style: none; } li { margin: 2px 0; } p { margin: 3px 0; }
    .mr-day { display: inline-block; min-width: 3.6em; color: #444; } .mr-sums span { margin-right: 1.4em; } .muted, .mr-past, .mr-done { color: #555; }
    .mr-foot { font-size: 9pt; color: #555; margin-top: 14px; }
    @media print { .no-print { display: none; } }
  </style></head><body><p class="no-print"><button onclick="window.print()">Print / Save as PDF</button></p>
  <h1>${esc(r.label)}</h1><p class="muted">${esc(name)}</p>${monthReviewHtml(r)}
  <p class="mr-foot">${esc(tr("Added up from what is kept in SuperSuit. Check the amounts against the papers."))}</p></body></html>`);
  w.document.close();
};

window.openMonthReview = function openMonthReview(month = "") {
  const box = document.createElement("div");
  box.className = "month-review";
  let r;
  const draw = m => {
    r = MonthReview.build(caseData, { month: m, farm: MatterType.of(caseData) === "farm" });
    const known = MonthReview.months(caseData);
    box.innerHTML = `
      <div class="mr-head">
        <button type="button" class="btn btn-small" data-mr="prev" aria-label="${esc(tr("The month before"))}">‹</button>
        <label class="visually-hidden" for="mrMonth">${esc(tr("Month"))}</label>
        <select id="mrMonth" class="field-input">${[...new Set([r.month, ...known])].sort().reverse().map(k => `<option value="${k}"${k === r.month ? " selected" : ""}>${esc(MonthReview.label(k))}</option>`).join("")}</select>
        <button type="button" class="btn btn-small" data-mr="next" aria-label="${esc(tr("The month after"))}">›</button>
        <span class="mr-spacer"></span>
        <button type="button" class="btn btn-small" data-mr="copy">${esc(tr("Copy"))}</button>
        <button type="button" class="btn btn-small" data-mr="print">${esc(tr("Print"))}</button>
      </div>
      ${monthReviewHtml(r)}
      <p class="field-hint">${esc(tr("Added up from what is kept in SuperSuit. Check the amounts against the papers."))}</p>`;
  };
  draw(month);
  box.addEventListener("change", e => { if (e.target.id === "mrMonth") draw(e.target.value); });
  box.addEventListener("click", async e => {
    const act = e.target.closest("[data-mr]")?.dataset.mr;
    if (act === "prev") draw(r.prev);
    if (act === "next") draw(r.next);
    if (act === "print") printMonthReview(r.month);
    if (act === "copy") {
      try { await navigator.clipboard.writeText(exportDocText(MonthReview.text(r))); notify(tr("Copied."), "success"); }
      catch { notify(tr("Couldn't copy. Use Print instead."), "error"); }
    }
  });
  openDialog({ title: "This month", content: box, actions: [{ label: "Close", value: null, variant: "primary" }] });
};
