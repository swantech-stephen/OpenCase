// Small estate (#821): person, heirs, assets, total vs. the limit, drafts; agent tool.
const { test, expect, openApp } = require("./helpers");

test("small estate from the menu and the agent", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); openSmallEstate(); });
  const d = page.locator("dialog.app-dialog .small-estate");
  await d.locator('[data-se="state"]').selectOption("TX");
  await d.locator('[data-se="name"]').fill("Jo Doe");
  await d.locator('[data-se="name"]').dispatchEvent("change");
  await d.locator('[data-se="diedOn"]').fill("2099-01-01");
  await d.locator('[data-se="diedOn"]').dispatchEvent("change");
  const heir = d.locator('[data-se-add="heir"]');
  await heir.locator('[name="name"]').fill("Sam Doe");
  await d.locator('[data-se-go="heir"]').click();
  const asset = d.locator('[data-se-add="asset"]');
  await asset.locator('[name="description"]').fill("Checking");
  await asset.locator('[name="holder"]').fill("Valley CU");
  await asset.locator('[name="value"]').fill("12,000");
  await d.locator('[data-se-go="asset"]').click();
  await expect(d.locator(".se-total")).toContainText("$12,000.00 of $75,000.00");
  await expect(d.locator(".se-total")).toContainText("2099-01-31");
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await d.locator('[data-se-letter="A1"]').click();
  await expect(page.getByText('Drafted "Letter to Valley CU about Checking"')).toBeVisible();
  const r = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) };
    const ok = await AgentTools.call("small_estate", { add_asset: { kind: "insurance", value: 50000, holder: "Life Co" }, draft: "affidavit" }, ctx);
    const bad = await AgentTools.call("small_estate", { add_asset: { kind: "gold", description: "bars" } }, ctx);
    return { drafted: ok.result.drafted, outside: ok.result.review.outside, bad: JSON.stringify(bad) };
  });
  expect(r.drafted).toBe("Outline: small estate affidavit for Jo Doe");
  expect(r.outside).toBe(5000000);
  expect(r.bad).toMatch(/Kind/);
});
