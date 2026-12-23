// This month (#1383): a month of the farm's records on one page, stepped through and handed to the agent
const { test, expect, openApp } = require("./helpers");

test("Records → This month shows a month of the farm, steps back, and the agent's tool gives the same", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("farm"));
  await expect(page.locator("#matterTitle")).toContainText("MacDonald Family Farm");
  const month = await page.evaluate(() => MonthReview.months(caseData).map(m => MonthReview.build(caseData, { month: m })).find(r => r.sales.count && r.money.lines).month);

  await page.locator("#workspace details.menu > summary", { hasText: /^Records$/ }).click();
  await page.locator("#workspace details.menu[open] .menu-item", { hasText: "This month" }).click();
  const dlg = page.locator("dialog[open]", { hasText: "This month" });
  await expect(dlg.locator("#mrMonth")).toBeVisible();
  await dlg.locator("#mrMonth").selectOption(month);
  await expect(dlg.locator(".mr-part h3")).toContainText(["Money", "Sales", "What happened"]);
  await expect(dlg).toContainText("paid out");
  await expect(dlg).toContainText("Document 1, Pg 1");   // a records matter's word for it
  await expect(dlg).not.toContainText("Exhibit 1");
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });

  // Back a month, then forward again
  const shown = () => dlg.locator("#mrMonth").inputValue();
  await dlg.locator("[data-mr=prev]").click();
  expect(await shown()).toBe(await page.evaluate(m => MonthReview.shift(m, -1), month));
  await dlg.locator("[data-mr=next]").click();
  expect(await shown()).toBe(month);

  // The printed copy is the same page
  const printed = await page.evaluate(m => { let html = ""; const real = window.open; window.open = () => ({ document: { write: h => { html = h; }, close() {} } }); printMonthReview(m); window.open = real; return html; }, month);
  expect(printed).toContain("Print / Save as PDF");
  expect(printed).toContain("MacDonald Family Farm");
  expect(printed).toContain("paid out");
  await dlg.getByRole("button", { name: "Close" }).click();

  const before = await page.evaluate(() => JSON.stringify(caseData));
  const got = await page.evaluate(async m => (await AgentTools.get("month_review").run({ month: m }, { fail: e => ({ error: e }) })), month);
  expect(got.result.text).toContain("Money:");
  expect(got.result.text).toContain("Sales:");
  const bad = await page.evaluate(async () => AgentTools.get("month_review").run({ month: "July" }, { fail: e => ({ error: e }) }));
  expect(bad.error).toContain("like 2026-07");
  expect(await page.evaluate(() => JSON.stringify(caseData))).toBe(before);
});
