// Arbitration clause (#680): reading the clause, waiver signs, grounds, the opposition and the motion to compel,
// and the agent's arbitration_clause tool.
const { test, expect, openApp } = require("./helpers");

const CLAUSE = "Any dispute shall be resolved by binding arbitration under the AAA Consumer Rules, on an individual basis. Either party may bring an individual claim in small claims court instead.";

test("arbitration: clause, waiver and drafts", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await page.waitForFunction(() => caseData.timeline.length > 0);

  page.evaluate(() => { openArbitration(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Arbitration clause" });
  await dialog.locator('[data-ar="clause"]').fill(CLAUSE);
  await dialog.locator('[data-ar="clause"]').dispatchEvent("change");
  await expect(dialog.locator(".ar-found li")).toHaveCount(3);
  await expect(dialog.locator(".ar-warn", { hasText: "Rent-A-Center" })).toBeVisible();
  await dialog.locator('[data-ar-step="answer"]').check();
  await dialog.locator('[data-ar-step="discovery"]').check();
  await expect(dialog.locator(".ar-warn", { hasText: "supports waiver" })).toBeVisible();
  await dialog.locator('[data-ar-ground="waiver"]').check();
  await dialog.locator('[data-ar-ground="carveOut"]').check();
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft opposition" }).click();
  await page.waitForFunction(() => (caseData.drafts || []).some(d => d.title === "Opposition to motion to compel arbitration"));
  expect(await page.evaluate(() => caseData.drafts.find(d => d.title === "Opposition to motion to compel arbitration").html)).toContain("Morgan v. Sundance");
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  await dialog.locator('input[name="ar-side"][value="compel"]').check();
  await expect(dialog.locator(".ar-warn", { hasText: "given up by litigating first" })).toBeVisible();
  await dialog.getByRole("button", { name: "Draft motion to compel" }).click();
  await page.waitForFunction(() => (caseData.drafts || []).some(d => d.title === "Motion to compel arbitration"));
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());

  const out = await page.evaluate(async () => {
    const ctx = { run: { mode: "agent" }, claimEdit: () => null, fail: e => ({ error: e }) };
    return AgentTools.get("arbitration_clause").run({ side: "oppose" }, ctx);
  });
  expect(out.result.clauseShows.map(f => f.id)).toContain("carveOut");
  expect(out.result.waiver.strong).toBe(true);
});
