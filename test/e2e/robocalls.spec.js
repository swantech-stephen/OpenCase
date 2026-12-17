// Robocalls and junk texts (#880): the record, calls typed and pasted, which count, a draft, the agent tool and Deadlines.
const { test, expect, openApp } = require("./helpers");

test("robocalls: log calls, see which count, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); openRobocalls(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Robocalls and junk texts" });
  const set = async (k, v) => { const i = dialog.locator(`[data-rbc="${k}"]`); await i.fill(v); await i.dispatchEvent("change"); };
  await set("caller", "Warranty Co");
  await set("myNumber", "555-000-1111");
  await dialog.locator('[data-rbc="consent"]').selectOption("none");
  await dialog.locator('.rbc-add [data-new="on"]').fill("2099-05-01");
  await dialog.locator('.rbc-add [data-new="time"]').fill("14:03");
  await dialog.locator('.rbc-add [data-new="from"]').fill("555-123-4567");
  await dialog.getByRole("button", { name: "Add call" }).click();
  await expect(dialog.locator(".rbc-yes", { hasText: "Prerecorded call to a cell phone" })).toBeVisible();
  await dialog.locator(".rbc-paste summary").click();
  await dialog.locator("[data-rbc-log]").fill("5/2/2099 9:15 AM (555) 123-4567 prerecorded\n5/3/2099 10:00 AM (555) 123-4567 recorded");
  await dialog.getByRole("button", { name: "Add these calls" }).click();
  await expect(dialog.locator(".rbc-due", { hasText: "3 possible violations: $1,500 to $4,500" })).toBeVisible();
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: demand letter" }).click();
  await expect(page.getByText('Drafted "TCPA demand letter"')).toBeVisible();
  expect(await page.evaluate(() => caseData.drafts.find(d => d.title === "TCPA demand letter").html)).toContain("Warranty Co");
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());

  const out = await page.evaluate(async () => {
    const r = await AgentTools.call("robocalls", { set: { stopOn: "2099-05-03" }, add: [{ on: "2099-05-10", from: "555-123-4567", voice: "live", purpose: "sales" }], draft: "stop" }, { claimEdit: () => null, fail: e => ({ error: e }) });
    return { calls: r.result.totals.calls, high: r.result.totals.high, drafted: r.result.drafted, dl: DeadlineRules.list(caseData, { now: "2099-05-01" }).some(d => d.id === "rbc-limit") };
  });
  expect(out).toEqual({ calls: 4, high: "$6,000", drafted: "Stop calling (revoke consent)", dl: true });
  await expect(dialog.getByRole("button", { name: "Small claims", exact: true })).toBeVisible();
});
