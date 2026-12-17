// Get something taken down (#847): add an item, mark it reported, draft, and the agent tool
const { test, expect, openApp } = require("./helpers");

test("content takedown: items, status, drafts and agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); openContentTakedown(); });
  const d = page.locator("dialog.app-dialog .content-takedown");
  await expect(d).toBeVisible();
  await d.locator('[data-tkd="name"]').fill("Pat Doe");
  await d.locator('[data-tkd="name"]').dispatchEvent("change");
  await d.locator('.tkd-add [data-new="url"]').fill("https://d.example/copy");
  await d.locator('.tkd-add [data-new="platform"]').fill("Site D");
  await d.locator('.tkd-add [data-new="kind"]').selectOption("copyright");
  await d.locator("[data-tkd-add]").click();
  await expect(d.locator(".tkd-list")).toContainText("Site D");
  await expect(d.locator(".tkd-list")).toContainText("DMCA");
  await d.locator('[data-field="reportedOn"]').fill("2026-11-01");
  await d.locator('[data-field="reportedOn"]').dispatchEvent("change");
  await expect(d.locator(".tkd-list")).toContainText("Still up: follow up");
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await d.locator('[data-tkd-doc="dmca"]').click();
  await expect(page.getByText('Drafted "DMCA takedown notice"')).toBeVisible();
  const r = await page.evaluate(() => AgentTools.call("content_takedown", { add_items: [{ url: "https://e.example/fake", kind: "impersonation", platform: "Site E" }], draft: "impersonation" }, { claimEdit: () => null, fail: e => ({ error: e }) }));
  expect(r.result.items.length).toBe(2);
  expect(r.result.items[1].route).toContain("impersonation");
  expect(r.result.drafted).toBe("Impersonation report");
});
