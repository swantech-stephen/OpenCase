// Health insurance denial (#860): the plan, the denial, dates, drafts, the agent tool and Deadlines.
const { test, expect, openApp } = require("./helpers");

test("health appeal: record, dates, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); openHealthAppeal(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Health insurance denial" });
  const set = async (k, v) => { const i = dialog.locator(`[data-hap="${k}"]`); await i.fill(v); await i.dispatchEvent("change"); };
  await dialog.locator('[data-hap="planKind"]').selectOption("employer");
  await dialog.locator('[data-hap="request"]').selectOption("preService");
  await set("plan", "Acme Health");
  await set("item", "lumbar MRI");
  await set("reason", "Not medically necessary");
  await set("denialOn", "2099-01-10");
  await expect(dialog.locator(".hap-due", { hasText: "Appeal by 2099-07-09" })).toBeVisible();
  await dialog.locator('[data-hap="urgent"]').check();
  await expect(dialog.locator(".hap-warn", { hasText: "expedited" }).first()).toBeVisible();
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: appeal letter" }).click();
  await expect(page.getByText('Drafted "Expedited appeal of health plan denial"')).toBeVisible();
  expect(await page.evaluate(() => caseData.drafts.find(d => d.title === "Expedited appeal of health plan denial").html)).toContain("lumbar MRI");
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());

  const out = await page.evaluate(async () => {
    const r = await AgentTools.call("health_appeal", { set: { internalFiledOn: "2099-01-12", internalDecisionOn: "2099-01-14", internalResult: "denied" }, draft: "external" }, { claimEdit: () => null, fail: e => ({ error: e }) });
    return { next: r.result.dates.nextBy, drafted: r.result.drafted, dl: DeadlineRules.list(caseData, { now: "2099-01-15" }).some(d => d.id === "hap-next") };
  });
  expect(out).toEqual({ next: "2099-05-14", drafted: "Request for review of health plan denial", dl: true });
});
