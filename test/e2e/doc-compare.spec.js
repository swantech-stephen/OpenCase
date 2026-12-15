// Compare two documents (issue #348): two versions of a lease, the changes side by side, one saved as a fact,
// and the agent's tool gives the same answer.
const { test, expect, openApp } = require("./helpers");

test("compare two versions of a lease and save a change", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    const ex = (id, text) => ({ id, name: `${id}.pdf`, tags: ["evidence"], pages: [{ rawText: text }] });
    caseData.documents = [
      ex("Exhibit 1", "The rent is $500 per month, payable by check on the first. Tenant pays water. Late fee is $25 after five days."),
      ex("Exhibit 2", "The rent is $650 per month, payable by check on the first. Late fee is $25 after five days. Landlord may enter at any time.")
    ];
    saveCaseState(); renderAll();
  });
  await page.locator("summary", { hasText: /^Evidence$/ }).click();
  await page.getByRole("button", { name: /Compare two documents/ }).click();
  const box = page.locator(".doc-compare");
  await box.locator('[data-dc="b"]').selectOption("Exhibit 2");
  await box.getByRole("button", { name: "Compare", exact: true }).click();
  await expect(box.locator(".dc-stats")).toContainText("3 changes");
  await expect(box.locator(".dc-changed del")).toHaveText("$500");
  await expect(box.locator(".dc-changed ins")).toHaveText("$650");
  await expect(box.locator(".dc-removed del")).toContainText("Tenant pays water.");
  await expect(box.locator(".dc-added ins")).toContainText("Landlord may enter at any time.");
  await box.locator(".dc-changed [data-dc-save]").click();
  await expect(box.locator(".dc-changed [data-dc-save]")).toHaveText("Saved");
  const fact = await page.evaluate(() => caseData.timeline[caseData.timeline.length - 1].event);
  expect(fact).toBe('Exhibit 1 says "$500" where Exhibit 2 says "$650". #[Exhibit 1, Pg 1] #[Exhibit 2, Pg 1]');

  // Same answer through the agent's tool
  const viaTool = await page.evaluate(async () => {
    const r = await AgentTools.get("compare_documents").run({ a: "Exhibit 1", b: "Exhibit 2" }, { claimEdit: () => {}, fail: e => ({ error: e }), inPool: false });
    return r.result.changes.map(c => c.type);
  });
  expect(viaTool).toEqual(["changed", "removed", "added"]);
});
