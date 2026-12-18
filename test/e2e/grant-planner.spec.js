// Grant planner plugin (#1064): turned on, it's under Case → More; plan a grant, see the totals and what to fix,
// draft the budget narrative, see the deadline in the list, and the agent tool works on the same plan.
const { test, expect, openApp } = require("./helpers");

test("plan a grant in the grant planner panel and with its agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => openPlugins());
  const gp = page.locator('dialog[open] .plugins-panel [data-plugin="grant-planner"]');
  await expect(gp).toContainText("1 panel (grant-planner)");
  await gp.locator('[data-pl="toggle"]').check();
  await page.reload();
  await expect.poll(() => page.evaluate(() => typeof AgentTools !== "undefined" && AgentTools.has("grant_planner"))).toBe(true);
  await page.evaluate(() => startEmptyCase());

  const item = page.locator('#pluginPanelsMenu [data-plugin-panel="grant-planner"]');
  await expect(item).toHaveCount(1);
  await page.evaluate(() => openGrantPlanner());
  const w = page.locator("dialog[open] .grant-planner");
  await expect(w).toContainText("not financial, tax or legal advice");
  await w.locator('[data-p="title"]').fill("Cold storage");
  await w.locator('[data-p="title"]').dispatchEvent("change");
  await w.getByRole("button", { name: "Add a grant" }).click();
  const g = w.locator(".gp-grant").first();
  await g.locator('[data-g="funder"]').fill("State Dept of Agriculture");
  await g.locator('[data-g="funder"]').dispatchEvent("change");
  await g.locator('[data-g="cap"]').fill("10000");
  await g.locator('[data-g="cap"]').dispatchEvent("change");
  await g.locator('[data-g="deadline"]').fill("2099-03-01");
  await g.locator('[data-g="deadline"]').dispatchEvent("change");
  await g.locator('[data-g="matchType"]').selectOption("percent-total");
  await g.locator('[data-g="match"]').fill("25");
  await g.locator('[data-g="match"]').dispatchEvent("change");
  await g.getByRole("button", { name: "Add a line" }).click();
  const row = g.locator("tr[data-item]").first();
  await row.locator('[data-f="category"]').selectOption("equipment");
  await row.locator('[data-f="description"]').fill("Walk-in cooler");
  await row.locator('[data-f="description"]').dispatchEvent("change");
  await row.locator('[data-f="unitCost"]').fill("12000");
  await row.locator('[data-f="unitCost"]').dispatchEvent("change");
  await expect(g.locator(".gp-totals")).toContainText("Total $12,000.00");
  await expect(g.locator(".gp-flags")).toContainText("over the $10,000.00 cap");
  await expect(g.locator(".gp-flags")).toContainText("short of the $3,000.00 required");
  await g.locator("tr[data-item]").first().locator('[data-f="matchShare"]').fill("3000");
  await g.locator("tr[data-item]").first().locator('[data-f="matchShare"]').dispatchEvent("change");
  await expect(g.locator(".gp-totals")).toContainText("Asked of the funder $9,000.00");
  await expect(g.locator(".gp-flags")).not.toContainText("cap");
  await g.getByRole("button", { name: "Draft: budget narrative" }).click();
  await expect(g.locator(".gp-draft textarea")).toHaveValue(/Walk-in cooler/);
  await page.screenshot({ path: test.info().outputPath("grant-planner.png") });
  await page.locator("dialog[open] .app-dialog-actions").getByRole("button", { name: "Close" }).click();

  const r = await page.evaluate(async () => {
    const due = DeadlineRules.list(caseData).find(e => e.type === "plugin");
    const out = await AgentTools.call("grant_planner", { action: "add_items", items: [{ category: "supplies", description: "Crates", qty: 10, unitCost: 10, why: "Harvest" }] }, { mode: "agent", claimEdit: () => ({}) });
    return { due: due && due.due, title: due && due.title, total: out.result.total };
  });
  expect(r).toEqual({ due: "2099-03-01", title: "Grant application: State Dept of Agriculture", total: 12100 });

  // Turn it back off so other tests start with plugins off
  await page.evaluate(() => openPlugins());
  await page.locator('dialog[open] .plugins-panel [data-plugin="grant-planner"] [data-pl="toggle"]').uncheck();
});
