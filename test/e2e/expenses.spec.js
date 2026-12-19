// Expenses by category (#1071): a farm's payment lines get category guesses, one is sorted by hand, a cash receipt is
// added, and the year's totals and CSV follow
const { test, expect, openApp } = require("./helpers");

test("payments sort into categories with a year's totals and a CSV", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    MatterType.set(caseData, "farm"); applyMatterType();
    Payments.add(caseData, [
      { date: "2026-03-09", description: "Co-op feed and hay", amount: 41000, kind: "payment", cite: "Exhibit 1, Pg 1" },
      { date: "2026-04-01", description: "Shell diesel", amount: 12000, kind: "payment", cite: "Exhibit 1, Pg 2" },
      { date: "2026-04-15", description: "Cattle sale", amount: 250000, kind: "deposit", cite: "Exhibit 1, Pg 2" },
      { date: "2026-05-03", description: "Mystery charge", amount: 500, kind: "payment", cite: "Exhibit 1, Pg 3" }
    ]);
    renderAll();
    openPayments();
  });
  const dlg = page.locator("dialog[open]").last();
  const year = dlg.locator(".pay-year");
  await expect(year).toContainText("Money out $535.00");
  await expect(year.locator(".pay-unsorted")).toContainText("3");
  await dlg.locator("[data-pay-guess]").click();
  await expect(dlg.locator(".pay-note")).toContainText("Guessed a category for 3 lines");
  await expect(year.locator(".pay-unsorted")).toContainText("1");
  await expect(year).toContainText("Feed");
  await dlg.locator("tr", { hasText: "Mystery charge" }).locator("[data-pay-cat]").selectOption("Supplies");
  await expect(year.locator(".pay-unsorted")).toHaveCount(0);

  await dlg.locator(".pay-hand summary").click();
  await dlg.locator("[data-hand-add]").click();
  await expect(dlg.locator(".pay-note")).toContainText("Give the date");
  await dlg.locator("[data-hand-date]").fill("2026-06-01");
  await dlg.locator("[data-hand-desc]").fill("Cash for fence posts");
  await dlg.locator("[data-hand-amount]").fill("$45.50");
  await dlg.locator("[data-hand-add]").click();
  await expect(dlg.locator("tr", { hasText: "Cash for fence posts" })).toContainText("By hand");
  await expect(year.locator(".pay-unsorted")).toContainText("$45.50");

  const [dl] = await Promise.all([page.waitForEvent("download"), dlg.locator("[data-pay-year-csv]").click()]);
  expect(dl.suggestedFilename()).toBe("money-2026.csv");
  const csv = require("fs").readFileSync(await dl.path(), "utf8");
  expect(csv).toContain("2026-03-09,Co-op feed and hay,Feed,,410.00");
  expect(csv).toContain("2026-05-03,Mystery charge,Supplies,,5.00");
  expect(csv).toContain("Cash for fence posts,Not sorted,,45.50,Entered by hand");
  await expect(dlg).toContainText("tax preparer");
  await dlg.screenshot({ path: process.env.SHOT || "/dev/null" }).catch(() => {});
});

test("the agent's expenses tool reads the year and adds a cash line", async ({ page }) => {
  await openApp(page);
  const out = await page.evaluate(async () => {
    startEmptyCase();
    MatterType.set(caseData, "business");
    Payments.add(caseData, [{ date: "2026-02-01", description: "Adobe subscription", amount: 2999, kind: "payment", cite: "Exhibit 1" }]);
    const ctx = { claimEdit: () => null, fail: e => ({ result: { error: e } }) };
    const t = AgentTools.get("expenses");
    await t.run({ action: "guess" }, ctx);
    await t.run({ action: "add", date: "2026-02-03", description: "Printer ink", amount: "20", category: "Office expense" }, ctx);
    return (await t.run({ action: "summary" }, ctx)).result;
  });
  expect(out.year).toBe("2026");
  expect(out.categories.map(c => c.category)).toEqual(["Software and subscriptions", "Office expense"]);
  expect(out.notSorted).toBe(0);
});
