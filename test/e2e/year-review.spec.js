// This year (#1396): a year of the farm's records month by month; its numbers agree with the months added up
const { test, expect, openApp } = require("./helpers");

test("Records → This year adds the months up, opens a month, prints, and the agent's tool gives the same", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("farm"));
  await expect(page.locator("#matterTitle")).toContainText("MacDonald Family Farm");
  // The year with the most money lines in the sample
  const year = await page.evaluate(() => YearReview.years(caseData).map(y => YearReview.build(caseData, { year: y })).sort((a, b) => b.totals.lines - a.totals.lines)[0].year);
  const sums = await page.evaluate(y => {
    const months = Array.from({ length: 12 }, (_, i) => MonthReview.build(caseData, { month: `${y}-${String(i + 1).padStart(2, "0")}` }));
    return { out: MonthReview.money(months.reduce((a, m) => a + m.money.out, 0)), busy: months.filter(m => !m.empty).length, first: months.find(m => m.money.lines).month };
  }, year);

  await page.locator("#workspace details.menu > summary", { hasText: /^Records$/ }).click();
  await page.locator("#workspace details.menu[open] .menu-item", { hasText: "This year" }).click();
  const dlg = page.locator("dialog[open]", { hasText: "This year" });
  await dlg.locator("#yrYear").selectOption(year);
  await expect(dlg.locator(".yr-table tbody tr")).toHaveCount(12);
  await expect(dlg.locator(".yr-table tbody tr:not(.is-empty)")).toHaveCount(sums.busy);
  await expect(dlg.locator(".yr-table tfoot .yr-num").first()).toHaveText(sums.out);
  await expect(dlg.locator(".mr-part h3")).toContainText(["Largest payments"]);
  await expect(dlg).not.toContainText(/Exhibit \d/);   // a records matter's word for a document
  // The longest bar is the month with the most money
  const widths = await dlg.locator(".yr-bar").evaluateAll(els => els.map(el => parseInt(el.style.width, 10)));
  expect(Math.max(...widths)).toBe(100);
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });

  // Back a year and forward again
  await dlg.locator("[data-yr=prev]").click();
  expect(await dlg.locator("#yrYear").inputValue()).toBe(String(Number(year) - 1));
  await dlg.locator("[data-yr=next]").click();
  expect(await dlg.locator("#yrYear").inputValue()).toBe(year);

  // A month opens on its own page
  await dlg.locator(`[data-yr-month="${sums.first}"]`).click();
  const month = page.locator("dialog[open]", { hasText: "This month" }).last();
  expect(await month.locator("#mrMonth").inputValue()).toBe(sums.first);
  await month.getByRole("button", { name: "Close" }).click();

  // The printed copy has the table and no buttons for the months
  const printed = await page.evaluate(y => { let html = ""; const real = window.open; window.open = () => ({ document: { write: h => { html = h; }, close() {} } }); printYearReview(y); window.open = real; return html; }, year);
  expect(printed).toContain("Print / Save as PDF");
  expect(printed).toContain("MacDonald Family Farm");
  expect(printed).toContain(sums.out);
  expect(printed).not.toContain("data-yr-month");
  await dlg.getByRole("button", { name: "Close" }).click();

  const before = await page.evaluate(() => JSON.stringify(caseData));
  const got = await page.evaluate(async y => AgentTools.get("year_review").run({ year: y }, { fail: e => ({ error: e }) }), year);
  expect(got.result.text).toContain(`${sums.out} paid out`);
  expect(got.result.text).toContain("By month:");
  const bad = await page.evaluate(async () => AgentTools.get("year_review").run({ year: "last year" }, { fail: e => ({ error: e }) }));
  expect(bad.error).toContain("like 2026");
  expect(await page.evaluate(() => JSON.stringify(caseData))).toBe(before);
});
