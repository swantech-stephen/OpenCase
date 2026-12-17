// Worker misclassified as an independent contractor (#913): the work, the questions, a pay period, a draft and the agent tool.
const { test, expect, openApp } = require("./helpers");

test("misclassification: questions, pay, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); openMisclassification(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Misclassified as a contractor" });
  await dialog.getByLabel("Company", { exact: true }).fill("FastDrop");
  await dialog.getByLabel("What I do for them").fill("Delivery driver");
  await dialog.getByLabel("State (two letters)").fill("CA");
  await dialog.getByLabel(/set your hours or shifts/).selectOption("yes");
  await dialog.getByLabel(/tell you how to do the work/).selectOption("yes");
  await expect(dialog.locator(".mcl-lean")).toContainText("Toward employee 2");
  await expect(dialog.locator(".mcl-warn")).toContainText('"ABC" test');
  await dialog.getByLabel("Period from").fill("2099-01-01");
  await dialog.getByLabel("Period to").fill("2099-01-07");
  await dialog.getByLabel("Paid", { exact: true }).fill("400");
  await dialog.getByLabel("Hours worked").fill("55");
  await dialog.getByLabel("My expenses").fill("100");
  await dialog.getByRole("button", { name: "Add pay period" }).click();
  await expect(dialog.locator(".mcl-lines")).toContainText("$5.45");
  await expect(dialog.locator(".mcl-warn")).toContainText("15 hours over 40");
  await expect(dialog.getByLabel("Company", { exact: true })).toHaveValue("FastDrop");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: SS-8 worksheet" }).click();
  await expect(page.getByText('Drafted "Worksheet for IRS Form SS-8"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) };
    const r = await AgentTools.call("misclassification", { answers: { tools: "yes", ownBusiness: "no" }, add_pay: [{ from: "2099-01-08", to: "2099-01-14", paid: 900, hours: 40 }], draft: "agency" }, ctx);
    return { emp: r.result.lean.employee, periods: r.result.pay.length, drafted: r.result.drafted, dl: DeadlineRules.list(caseData, { now: "2099-02-01" }).some(x => x.id === "mcl-flsa") };
  });
  expect(out).toEqual({ emp: 4, periods: 2, drafted: "Worker status summary for the labor agency", dl: true });
});
