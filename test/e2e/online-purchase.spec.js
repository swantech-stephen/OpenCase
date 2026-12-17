// Online marketplace purchase (#911): the order, both windows side by side, a draft and the agent tool.
const { test, expect, openApp } = require("./helpers");

test("online purchase: order, windows, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); openOnlinePurchase(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Online marketplace purchase" });
  await dialog.getByLabel("Bought on").selectOption("ebay");
  await dialog.getByLabel("What went wrong").selectOption("notreceived");
  await dialog.getByLabel("Item", { exact: true }).fill("Film camera");
  await dialog.getByLabel("Seller", { exact: true }).fill("vintage_cams");
  await dialog.getByLabel("Paid with").selectOption("card");
  await dialog.getByLabel("Ordered on").fill("2099-01-01");
  await dialog.getByLabel("Latest expected delivery").fill("2099-01-08");
  await dialog.getByLabel("Price ($)").fill("250");
  const wins = dialog.locator(".mkp-windows");
  await expect(wins).toContainText("eBay Money Back Guarantee");
  await expect(wins).toContainText("By 2099-02-07");
  await expect(wins).toContainText("By 2099-03-02");
  await expect(dialog.getByLabel("Seller", { exact: true })).toHaveValue("vintage_cams");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: card dispute" }).click();
  await expect(page.getByText('Drafted "Card dispute: online purchase"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) };
    const r = await AgentTools.call("online_purchase", { set: { claimOpenedOn: "2099-01-10" }, add_events: [{ date: "2099-01-09", who: "vintage_cams", said: "No reply" }], draft: "claim" }, ctx);
    return { done: r.result.windows.find(w => w.key === "platform").done, drafted: r.result.drafted, dl: DeadlineRules.list(caseData, { now: "2099-01-10" }).map(x => x.id).filter(x => x.startsWith("mkp-")) };
  });
  expect(out).toEqual({ done: true, drafted: "Buyer protection claim statement", dl: ["mkp-card"] });
});
