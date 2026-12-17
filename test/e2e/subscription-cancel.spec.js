// Subscription cancellations (#903): an attempt, charges, the total after cancelling, a draft, the agent tool and Deadlines.
const { test, expect, openApp } = require("./helpers");

test("subscription cancel: attempt, charges, total, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); openSubscriptionCancel(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Subscription won't cancel" });
  const set = async (k, v) => { const i = dialog.locator(`[data-sbc="${k}"]`); await i.fill(v); await i.dispatchEvent("change"); };
  await set("company", "FitCo Gym");
  await dialog.locator('[data-sbc="state"]').selectOption("CA");
  await expect(dialog.getByText("Cal. Bus. & Prof. Code")).toBeVisible();
  await dialog.getByLabel("Date you tried to cancel").fill("2020-01-15");
  await dialog.getByLabel("How you tried").selectOption("email");
  await dialog.getByLabel("Confirmation number").fill("C-77");
  await dialog.getByRole("button", { name: "Add attempt" }).click();
  for (const d of ["2020-01-01", "2020-02-01"]) {
    await dialog.getByLabel("Charge date").fill(d);
    await dialog.getByLabel("Charge amount").fill("40");
    await dialog.getByRole("button", { name: "Add charge" }).click();
  }
  await expect(dialog.locator(".sbc-total")).toContainText("$40.00");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: cancellation and refund" }).click();
  await expect(page.getByText('Drafted "Cancellation and refund request"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());

  const out = await page.evaluate(async () => {
    const r = await AgentTools.call("subscription_cancel", { add_charges: [{ date: "2099-03-01", amount: 40 }], draft: "ftc" }, { claimEdit: () => null, fail: e => ({ error: e }) });
    return { drafted: r.result.drafted, after: r.result.account.afterTotal, dl: DeadlineRules.list(caseData, { now: "2099-03-02" }).some(d => d.id.startsWith("sbc-")) };
  });
  expect(out).toEqual({ drafted: "FTC complaint: subscription", after: 8000, dl: true });
});
