// Function Module: This year (#1396). Records → This year: a year of the matter on one or two pages, built by
// YearReview (year-review.js) from the same pieces as This month. Step a year back or forward, open a month, copy
// it, or print it.

/** The year's page as HTML, used by the window and the printed copy */
window.yearReviewHtml = function yearReviewHtml(r, { links = true } = {}) {
  const M = MonthReview, doc = t => MatterType.docLabel(caseData, t);
  const part = (title, body) => (body ? `<section class="mr-part"><h3>${esc(tr(title))}</h3>${body}</section>` : "");
  const rows = items => `<ul class="mr-list">${items.join("")}</ul>`;
  const day = d => `<span class="mr-day">${esc(M.pretty(d))}</span>`;
  const bar = (cents, cls) => `<span class="yr-bar ${cls}" style="width:${r.peak ? Math.round((cents / r.peak) * 100) : 0}%"></span>`;
  const t = r.totals;
  if (r.empty) return `<p class="muted">${esc(tr("Nothing was kept for this year."))}</p>`;
  return `
    <p class="mr-sums"><span><strong>${esc(M.money(t.out))}</strong> ${esc(tr("paid out"))}</span><span><strong>${esc(M.money(t.in))}</strong> ${esc(tr("deposited"))}</span>${t.billed ? `<span><strong>${esc(M.money(t.billed))}</strong> ${esc(tr("billed"))}</span>` : ""}${t.salesCount ? `<span><strong>${esc(M.money(t.sales))}</strong> ${esc(tr("in {n} sales").replace("{n}", t.salesCount))}</span>` : ""}</p>
    ${r.before ? `<table class="yr-table yr-before"><caption>${esc(tr("Against {span}").replace("{span}", r.before.span))}${r.before.whole ? "" : ` <span class="muted">${esc(tr("(the same months)"))}</span>`}</caption>
      <thead><tr><td></td><th scope="col" class="yr-num">${esc(r.year)}</th><th scope="col" class="yr-num">${esc(r.before.year)}</th><th scope="col" class="yr-num">${esc(tr("Difference"))}</th></tr></thead>
      <tbody>${r.before.rows.filter(x => x.now || x.then).map(x => `<tr><th scope="row">${esc(tr(x.label))}</th><td class="yr-num">${esc(M.money(x.now))}</td><td class="yr-num">${esc(M.money(x.then))}</td><td class="yr-num">${x.diff ? `${x.diff > 0 ? "+" : "−"}${esc(M.money(Math.abs(x.diff)))}` : esc(tr("the same"))}</td></tr>`).join("")}</tbody>
    </table>` : ""}
    <table class="yr-table"><caption class="visually-hidden">${esc(tr("Money out and in, by month"))}</caption>
      <thead><tr><th scope="col">${esc(tr("Month"))}</th><th scope="col" class="yr-num">${esc(tr("Out"))}</th><th scope="col" class="yr-num">${esc(tr("In"))}</th><th scope="col" aria-hidden="true"></th><th scope="col" class="yr-num">${esc(tr("Events"))}</th><th scope="col" class="yr-num">${esc(tr("Notes"))}</th></tr></thead>
      <tbody>${r.months.map(m => `<tr class="${m.empty ? "is-empty" : ""}">
        <th scope="row">${links && !m.empty ? `<button type="button" class="yr-month" data-yr-month="${m.month}">${esc(tr(m.short))}</button>` : esc(tr(m.short))}</th>
        <td class="yr-num">${m.out ? esc(M.money(m.out)) : ""}</td><td class="yr-num">${m.in + m.sales ? esc(M.money(m.in + m.sales)) : ""}</td>
        <td class="yr-bars" aria-hidden="true">${bar(m.out, "is-out")}${bar(m.in + m.sales, "is-in")}${r.before && r.before.months[Number(m.month.slice(5)) - 1].out ? bar(r.before.months[Number(m.month.slice(5)) - 1].out, "is-before") : ""}</td>
        <td class="yr-num">${m.events || ""}</td><td class="yr-num">${m.notes || ""}</td></tr>`).join("")}</tbody>
      <tfoot><tr><th scope="row">${esc(tr("Year"))}</th><td class="yr-num">${esc(M.money(t.out))}</td><td class="yr-num">${esc(M.money(t.in + t.sales))}</td><td></td><td class="yr-num">${t.events || ""}</td><td class="yr-num">${t.notes || ""}</td></tr></tfoot>
    </table>
    ${part("Largest payments", r.biggest.length ? rows(r.biggest.map(b => `<li>${day(b.date)} ${esc(b.description)} <strong>${esc(M.money(b.amount))}</strong>${b.cite ? ` <span class="muted">${esc(doc(b.cite))}</span>` : ""}</li>`)) : "")}
    ${part("Service and repairs", r.service.length ? `${t.serviceCost ? `<p class="muted">${esc(M.money(t.serviceCost))} ${esc(tr("in all"))}</p>` : ""}${rows(r.service.map(s => `<li>${day(s.date)} <strong>${esc(s.item)}</strong> ${esc(s.what)}${s.cost ? ` <strong>${esc(M.money(s.cost))}</strong>` : ""}</li>`))}` : "")}
    ${part("Dates that came around", r.dates.length ? rows(r.dates.map(p => `<li>${day(p.date)} ${esc(p.title)}${p.done ? ` <span class="mr-done">${esc(tr("done"))}</span>` : p.past ? ` <span class="mr-past">${esc(tr("past, not marked done"))}</span>` : ""}</li>`)) : "")}
    ${(() => { const p = links && r.totals.lines ? PaperTrail.build(caseData, { year: r.year }) : null, costs = p ? PaperTrail.unlogged(caseData, { year: r.year }).length : 0;
      return p ? part("Paper behind the money", `<p class="yr-paper"><span>${esc(tr("{a} of {b}").replace("{a}", p.backed).replace("{b}", p.lines))} ${esc(tr("money lines have a paper behind them"))}${p.suggested ? `. ${esc(tr("{n} could be linked to a page already kept").replace("{n}", p.suggested))}` : ""}.${costs ? ` ${esc(tr("{n} service costs are on the equipment log but not in Money.").replace("{n}", costs))}` : ""}</span>${p.bare.length || costs ? `<button type="button" class="btn btn-small" data-yr="paper">${esc(tr("See them"))}</button>` : ""}</p>`) : ""; })()}
    ${part("Needs a look now", r.look.length ? rows(r.look.map(l => `<li><strong>${esc(l.area)}</strong> ${esc(l.first)}${l.count > 1 ? ` <span class="muted">${esc(tr("and {n} more").replace("{n}", l.count - 1))}</span>` : ""}</li>`)) : "")}`;
};

/** The year in a new window, to print or save as a PDF */
window.printYearReview = function printYearReview(year) {
  const r = YearReview.build(caseData, { year, farm: MatterType.of(caseData) === "farm" });
  const w = window.open("", "_blank");
  if (!w) return notify(tr("Allow pop-ups to print the year."), "error");
  w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(r.year)}</title><style>
    body { font-family: Georgia, serif; font-size: 11pt; line-height: 1.4; margin: 0.6in; color: #111; }
    h1 { font-size: 16pt; margin: 0 0 2px; } h3 { font-size: 11.5pt; margin: 12px 0 3px; border-bottom: 1px solid #999; }
    ul { margin: 0; padding-left: 0; list-style: none; } li { margin: 2px 0; } p { margin: 3px 0; }
    table { border-collapse: collapse; width: 100%; margin: 8px 0; } th, td { padding: 2px 6px; border-bottom: 1px solid #ccc; text-align: left; font-weight: normal; }
    .yr-num { text-align: right; } tfoot th, tfoot td { font-weight: bold; border-top: 1px solid #333; } .yr-bars { width: 30%; }
    .yr-bar { display: block; height: 5px; margin: 1px 0; background: #888; } .yr-bar.is-in { background: #333; } .visually-hidden { display: none; }
    .yr-bar.is-before { height: 2px; background: #bbb; } .yr-before { width: auto; min-width: 60%; } caption { text-align: left; font-weight: bold; padding: 4px 0; }
    .mr-day { display: inline-block; min-width: 3.6em; color: #444; } .mr-sums span { margin-right: 1.4em; } .muted, .mr-past, .mr-done { color: #555; } .is-empty { color: #888; }
    .mr-foot { font-size: 9pt; color: #555; margin-top: 14px; }
    @media print { .no-print { display: none; } }
  </style></head><body><p class="no-print"><button onclick="window.print()">Print / Save as PDF</button></p>
  <h1>${esc(r.year)}</h1><p class="muted">${esc(MatterType.nameOf(caseData) || "")}</p>${yearReviewHtml(r, { links: false })}
  <p class="mr-foot">${esc(tr("Added up from what is kept in SuperSuit. Check the amounts against the papers."))}</p></body></html>`);
  w.document.close();
};

window.openYearReview = function openYearReview(year = "") {
  const box = document.createElement("div");
  box.className = "month-review year-review";
  let r;
  const draw = y => {
    r = YearReview.build(caseData, { year: y, farm: MatterType.of(caseData) === "farm" });
    box.innerHTML = `
      <div class="mr-head">
        <button type="button" class="btn btn-small" data-yr="prev" aria-label="${esc(tr("The year before"))}">‹</button>
        <label class="visually-hidden" for="yrYear">${esc(tr("Year"))}</label>
        <select id="yrYear" class="field-input">${[...new Set([r.year, ...YearReview.years(caseData)])].sort().reverse().map(k => `<option value="${k}"${k === r.year ? " selected" : ""}>${k}</option>`).join("")}</select>
        <button type="button" class="btn btn-small" data-yr="next" aria-label="${esc(tr("The year after"))}">›</button>
        <span class="mr-spacer"></span>
        <button type="button" class="btn btn-small" data-yr="copy">${esc(tr("Copy"))}</button>
        <button type="button" class="btn btn-small" data-yr="print">${esc(tr("Print"))}</button>
      </div>
      ${yearReviewHtml(r)}
      <p class="field-hint">${esc(tr("Added up from what is kept in SuperSuit. Check the amounts against the papers."))} ${esc(tr("Pick a month to see it on its own page."))}${r.before ? ` ${esc(tr("The thin bar is what was paid out that month the year before."))}` : ""}</p>`;
  };
  draw(year);
  box.addEventListener("change", e => { if (e.target.id === "yrYear") draw(e.target.value); });
  box.addEventListener("click", async e => {
    const month = e.target.closest("[data-yr-month]")?.dataset.yrMonth;
    if (month) return openMonthReview(month);
    const act = e.target.closest("[data-yr]")?.dataset.yr;
    if (act === "prev") draw(r.prev);
    if (act === "next") draw(r.next);
    if (act === "print") printYearReview(r.year);
    if (act === "paper") openPaperTrail(r.year);
    if (act === "copy") {
      try { await navigator.clipboard.writeText(exportDocText(YearReview.text(r))); notify(tr("Copied."), "success"); }
      catch { notify(tr("Couldn't copy. Use Print instead."), "error"); }
    }
  });
  openDialog({ title: "This year", content: box, actions: [{ label: "Close", value: null, variant: "primary" }] });
};
