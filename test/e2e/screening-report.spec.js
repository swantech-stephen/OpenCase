// Screening report errors (#915): the denial, a wrong item, the dispute dates, a draft and the agent tool.
const { test, expect, openApp } = require("./helpers");

test("screening report: denial, items, dates, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); openScreeningReport(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Screening report errors" });
  await dialog.getByLabel("What it was for").selectOption("rental");
  await dialog.getByLabel("Landlord or company that ran it").fill("Maple Apartments");
  await dialog.getByLabel("Screening company").fill("RentCheck");
  await dialog.getByLabel("Denial notice received").fill("2099-01-05");
  await expect(dialog.locator(".srp-dates")).toContainText("2099-03-06");
  await dialog.getByLabel("Wrong item").fill("Eviction filing, 2091");
  await dialog.getByLabel("What's wrong with it").selectOption("dismissed");
  await dialog.getByLabel("What it should say").fill("Dismissed in my favor");
  await dialog.getByRole("button", { name: "Add item" }).click();
  await expect(dialog.locator(".srp-items")).toContainText("Eviction filing, 2091");
  await dialog.getByLabel("Dispute sent").fill("2099-01-10");
  await expect(dialog.getByLabel("Results received")).toBeVisible();
  await expect(dialog.locator(".srp-dates")).toContainText("Reinvestigation due 2099-02-09");
  await expect(dialog.getByLabel("Screening company")).toHaveValue("RentCheck");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: dispute" }).click();
  await expect(page.getByText('Drafted "Dispute of the screening report"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) };
    const r = await AgentTools.call("screening_report", { add_items: [{ what: "Judgment 2080", problem: "old" }], set: { moreInfoOn: "2099-01-20" }, draft: "user" }, ctx);
    return { items: r.result.record.items.length, extended: r.result.dates.extended, drafted: r.result.drafted, dl: DeadlineRules.list(caseData, { now: "2099-01-11" }).map(x => x.id).filter(x => x.startsWith("srp-")).sort() };
  });
  expect(out).toEqual({ items: 2, extended: true, drafted: "Letter asking to reconsider: the report is disputed", dl: ["srp-limit", "srp-report", "srp-results"] });
});
