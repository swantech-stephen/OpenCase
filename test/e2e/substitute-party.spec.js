// A party died or can't act (#682): record a death, the 90-day clock, the drafts, and the agent's substitute_party tool.
const { test, expect, openApp } = require("./helpers");

test("substitute party: death, 90 days, statement and motion", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await page.waitForFunction(() => caseData.timeline.length > 0);
  await page.evaluate(() => { caseData.caseInfo.jurisdiction = "US"; });

  page.evaluate(() => { openSubstituteParty(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "A party died or can't act" });
  await dialog.locator('[data-sp-new="party"]').fill("John Roe");
  await dialog.locator('[data-sp-new="side"]').selectOption("defendant");
  await dialog.locator("[data-sp-add]").click();
  const ev = dialog.locator(".sp-event");
  await expect(ev).toHaveCount(1);
  await expect(dialog.locator(".sp-warn", { hasText: "No statement noting John Roe's death" })).toBeVisible();
  const fill = async (k, v) => { const el = ev.locator(`[data-k="${k}"]`); await el.fill(v); await el.dispatchEvent("change"); };
  await fill("date", "2027-01-10");
  await fill("suggestionServedOn", "2027-02-01");
  await fill("representative", "Mary Roe");
  await ev.locator('[data-k="capacity"]').selectOption("executor");
  await expect(ev.locator(".sp-due")).toContainText("May 2, 2027");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await ev.getByRole("button", { name: "Draft statement of death" }).click();
  await page.waitForFunction(() => (caseData.drafts || []).some(d => d.title === "Statement of death (John Roe)"));
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  await ev.getByRole("button", { name: "Draft motion to substitute" }).click();
  await page.waitForFunction(() => (caseData.drafts || []).some(d => d.title === "Motion to substitute (John Roe)"));
  expect(await page.evaluate(() => caseData.drafts.find(d => d.title === "Motion to substitute (John Roe)").html)).toContain("Mary Roe, executor of John Roe");
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());

  const out = await page.evaluate(async () => {
    const ctx = { run: { mode: "agent" }, claimEdit: () => null, fail: e => ({ error: e }) };
    return AgentTools.get("substitute_party").run({ add: { kind: "minor", party: "A.B.", representative: "C.B.", capacity: "next friend" } }, ctx);
  });
  expect(out.result.events.length).toBe(2);
  expect(out.result.events[0].dueOn).toBe("2027-05-02");
});
