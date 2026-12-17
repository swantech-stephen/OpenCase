// Change of address (#776): save new contact info, the signature block uses it, track and draft the notice.
const { test, expect, openApp } = require("./helpers");

test("change of address: new info, the notice and the agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await page.waitForFunction(() => caseData.timeline.length > 0);

  page.evaluate(() => { openContactChange(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Change of address" });
  await dialog.locator('[data-cc-new="address"]').fill("22 Brick Lane\nHollowbrook, GA 30001");
  await dialog.locator('[data-cc-new="phone"]').fill("555-0199");
  await dialog.locator("[data-cc-save]").click();
  await expect(dialog.locator(".cc-now")).toContainText("22 Brick Lane");
  await expect(dialog.locator(".cc-warn")).toContainText("File the notice by");
  await dialog.locator('[data-cc-step="efiling"]').check();
  await expect(dialog.locator('[data-cc-step="efiling"]')).toBeChecked();
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });

  await dialog.locator("[data-cc-draft]").click();
  await page.waitForFunction(() => (caseData.drafts || []).some(d => d.title === "Notice of Change of Address"));
  const html = await page.evaluate(() => caseData.drafts.find(d => d.title === "Notice of Change of Address").html);
  expect(html).toContain("NOTICE OF CHANGE OF ADDRESS");
  expect(html).toContain("22 Brick Lane");
  expect(html).toContain("555-0199");
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());

  const out = await page.evaluate(async () => (await AgentTools.call("change_of_address", { filedOn: "2026-12-18" }, { caseData, run: { mode: "agent" }, claimEdit: () => null })).result);
  expect(out.latest.filedOn).toBe("2026-12-18");
  expect(out.onFile.phone).toBe("555-0199");
});
