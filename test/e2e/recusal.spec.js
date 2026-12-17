// Ask the judge to step aside (#669): the Georgia deadline, facts with sources, the rulings-only warning, the drafts,
// and the agent's recusal_motion tool.
const { test, expect, openApp } = require("./helpers");

test("recusal: deadline, facts, warning and drafts", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await page.waitForFunction(() => caseData.timeline.length > 0);
  await page.evaluate(() => { caseData.caseInfo.jurisdiction = "GA"; });

  page.evaluate(() => { openRecusal(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Ask the judge to step aside" });
  for (const [k, v] of [["judge", "Judge Example"], ["learnedOn", "2027-05-01"], ["hearingOn", "2027-05-30"]]) {
    await dialog.locator(`[data-rc="${k}"]`).fill(v);
    await dialog.locator(`[data-rc="${k}"]`).dispatchEvent("change");
  }
  await expect(dialog.locator(".rc-due")).toContainText("May 6, 2027");
  await dialog.locator('[data-rc-ground="bias"]').check();
  await dialog.locator("[data-rc-fact]").fill("The judge denied my motion to compel.");
  await dialog.locator("[data-rc-source]").fill("Order of April 2");
  await dialog.locator("[data-rc-add]").click();
  await expect(dialog.locator(".rc-warn", { hasText: "Liteky" })).toBeVisible();
  await dialog.locator('[data-rc-ground="relationship"]').check();
  await dialog.locator("[data-rc-fact]").fill("The judge's spouse is a partner at defense counsel's firm.");
  await dialog.locator("[data-rc-source]").fill("State Bar directory");
  await dialog.locator("[data-rc-add]").click();
  await expect(dialog.locator(".rc-warn", { hasText: "Liteky" })).toHaveCount(0);
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft motion and affidavit" }).click();
  await page.waitForFunction(() => (caseData.drafts || []).some(d => d.title === "Affidavit (recusal)"));
  expect(await page.evaluate(() => caseData.drafts.find(d => d.title === "Motion to recuse").html)).toContain("Rule 25");
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());

  const out = await page.evaluate(async () => {
    const ctx = { run: { mode: "agent" }, claimEdit: () => null, fail: e => ({ error: e }) };
    return AgentTools.get("recusal_motion").run({}, ctx);
  });
  expect(out.result.dueOn).toBe("2027-05-06");
  expect(out.result.facts.length).toBe(2);
});
