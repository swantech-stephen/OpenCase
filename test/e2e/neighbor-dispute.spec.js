// Neighbor dispute (#829): the problem, an incident, damage, the time limit, drafts; agent tool.
const { test, expect, openApp } = require("./helpers");

test("neighbor dispute from the menu and the agent", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); openNeighborDispute(); });
  const d = page.locator("dialog.app-dialog .neighbor-dispute");
  const set = async (k, v) => { await d.locator(`[data-nd="${k}"]`).fill(v); await d.locator(`[data-nd="${k}"]`).dispatchEvent("change"); };
  await d.locator('[data-nd="kind"]').selectOption("tree");
  await d.locator('[data-nd="state"]').selectOption("GA");
  await set("neighbor", "Sam Lee");
  await set("description", "a dead oak fell on my fence");
  await set("damageOn", "2099-04-01");
  await expect(d.locator(".nd-total")).toContainText("time limit about 2103-04-01");
  const inc = d.locator('[data-nd-add="incident"]');
  await inc.locator('[name="on"]').fill("2099-04-01");
  await inc.locator('[name="what"]').fill("Oak fell in the storm");
  await inc.locator('[name="proof"]').fill("photos");
  await d.locator('[data-nd-go="incident"]').click();
  await expect(d.locator(".nd-list").first()).toContainText("Oak fell in the storm");
  const dmg = d.locator('[data-nd-add="damage"]');
  await dmg.locator('[name="label"]').fill("Fence repair");
  await dmg.locator('[name="amount"]').fill("1200");
  await dmg.locator('[name="source"]').fill("Acme Fence estimate");
  await d.locator('[data-nd-go="damage"]').click();
  await expect(d.locator(".nd-total")).toContainText("damage $1,200.00");
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await d.locator('[data-nd-doc="letter"]').click();
  await expect(page.getByText('Drafted "Letter to neighbor"')).toBeVisible();
  const r = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) };
    const ok = await AgentTools.call("neighbor_dispute", { set: { demandSentOn: "2099-05-01" }, add_damage: { label: "Tree removal", amount: 650 }, draft: "court" }, ctx);
    const bad = await AgentTools.call("neighbor_dispute", { set: { kind: "ghost" } }, ctx);
    return { drafted: ok.result.drafted, total: ok.result.total, reply: ok.result.dates.replyBy, bad: JSON.stringify(bad) };
  });
  expect(r.drafted).toBe("Outline: small claims against neighbor");
  expect(r.total).toBe(185000);
  expect(r.reply).toBe("2099-05-15");
  expect(r.bad).toMatch(/Kind/);
});
