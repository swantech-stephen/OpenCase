// Notice of lis pendens (#673): the property-count check, adding the property, the notice, recording and the
// cancellation, and the agent's lis_pendens tool.
const { test, expect, openApp } = require("./helpers");

test("lis pendens: property check, notice and cancellation", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await page.waitForFunction(() => caseData.timeline.length > 0);
  await page.evaluate(() => { caseData.caseInfo.jurisdiction = "GA"; caseData.counts = [{ title: "Breach of contract", description: "Damages." }]; });

  page.evaluate(() => { openLisPendens(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Notice of lis pendens" });
  await expect(dialog.locator(".lp-warn", { hasText: "slander of title" })).toBeVisible();
  await dialog.locator('[data-lp="relief"]').fill("Set aside the deed as a fraudulent conveyance");
  await dialog.locator('[data-lp="relief"]').dispatchEvent("change");
  await expect(dialog.locator(".lp-warn", { hasText: "slander of title" })).toHaveCount(0);
  await dialog.locator('[data-lp-new="description"]').fill("All that tract or parcel of land lying in Land Lot 12 of the 17th District, being Lot 4, Block B");
  await dialog.locator('[data-lp-new="county"]').fill("Cobb");
  await dialog.locator('[data-lp-new="owner"]').fill("John Roe");
  await dialog.locator("[data-lp-add]").click();
  await expect(dialog.locator(".lp-props li")).toHaveCount(1);
  await expect(dialog.locator(".lp-warn")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Draft the notice" }).click();
  await page.waitForFunction(() => (caseData.drafts || []).some(d => d.title === "Notice of lis pendens"));
  expect(await page.evaluate(() => caseData.drafts.find(d => d.title === "Notice of lis pendens").html)).toContain("44-14-610");
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  for (const [k, v] of [["recordedOn", "2026-02-01"], ["book", "1234"], ["page", "56"], ["endedOn", "2026-09-01"]]) {
    await dialog.locator(`[data-lp="${k}"]`).fill(v);
    await dialog.locator(`[data-lp="${k}"]`).dispatchEvent("change");
  }
  await expect(dialog.locator(".lp-warn", { hasText: "Record a cancellation" })).toBeVisible();
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft the cancellation" }).click();
  await page.waitForFunction(() => (caseData.drafts || []).some(d => d.title === "Cancellation of lis pendens"));
  expect(await page.evaluate(() => caseData.drafts.find(d => d.title === "Cancellation of lis pendens").html)).toContain("Deed Book 1234, Page 56");
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());

  const out = await page.evaluate(async () => {
    const ctx = { run: { mode: "agent" }, claimEdit: () => null, fail: e => ({ error: e }) };
    return AgentTools.get("lis_pendens").run({ cancelledOn: "2026-09-10" }, ctx);
  });
  expect(out.result.warnings).toEqual([]);
});
