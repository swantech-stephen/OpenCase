// Inspect a place or thing (#766): add one, mark testing, see the warning, draft the request, agent tool
const { test, expect, openApp } = require("./helpers");

test("entry inspection request", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData.drafts = []; caseData.inspections = []; renderAll(); openEntryInspection(); });
  const dlg = page.locator("dialog.app-dialog", { has: page.locator(".entry-inspection") });
  await dlg.locator("[data-ei-new]").fill("the box truck");
  await dlg.getByRole("button", { name: "Add", exact: true }).click();
  const item = dlg.locator(".ei-item").first();
  await item.locator('[data-ei="controlledBy"]').fill("Acme Freight");
  await item.locator('[data-ei="controlledBy"]').dispatchEvent("change");
  await item.locator('[data-ei-act="test"]').check();
  await expect(item.locator(".ei-warn")).toContainText("Testing or sampling");
  await item.locator('[data-ei="date"]').fill("2027-01-10");
  await item.locator('[data-ei="date"]').dispatchEvent("change");
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await dlg.getByRole("button", { name: "Draft the request" }).click();
  await page.waitForFunction(() => caseData.drafts.some(d => d.title === "Request to inspect the box truck"));
  expect(await page.evaluate(() => caseData.drafts.find(d => d.title === "Request to inspect the box truck").html)).toContain("Acme Freight produce and permit inspection");
  const r = await page.evaluate(async () => AgentTools.get("entry_inspection").run({ id: "I1", servedOn: "2026-01-01" }, { claimEdit: () => null, fail: e => ({ error: e }) }));
  expect(r.result.answerDue).toBe("2026-01-31");
});
