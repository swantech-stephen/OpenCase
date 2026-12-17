// Cancel in the cooling-off period (#929): the deadline, the partial refresh, a draft and the agent tool.
const { test, expect, openApp } = require("./helpers");

test("cooling off: deadline skips Sunday and Christmas, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); openCoolingOff(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Cancel in the cooling-off period" });
  await dialog.getByLabel("Seller", { exact: true }).fill("Pure Water Co");
  await dialog.getByLabel("What it was for").fill("Water filter");
  await dialog.getByLabel("Price ($)").fill("1895");
  await dialog.getByLabel("Signed on").fill("2099-12-23");
  await dialog.getByLabel("Did they give me a cancellation form?").selectOption("true");
  await expect(dialog.locator(".cof-info")).toContainText("3 business days");
  // Dec 23 2099 is a Wednesday: Thu 24, Christmas Fri 25 skipped, Sat 26, Sun 27 skipped, Mon 28
  await expect(dialog.locator(".cof-info")).toContainText("2099-12-28");
  await expect(dialog.getByLabel("Seller", { exact: true })).toHaveValue("Pure Water Co");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByLabel("I sent the cancellation").fill("2099-12-24");
  await expect(dialog.locator(".cof-info")).toContainText("Refund due by");
  await dialog.getByRole("button", { name: "Draft: cancellation notice" }).click();
  await expect(page.getByText('Drafted "Notice of cancellation"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) };
    const r = await AgentTools.call("cooling_off", { set: { kind: "loan", seller: "Acme Lending", signedOn: "2099-05-04", cancelSentOn: "", gotForm: true }, draft: "notice" }, ctx);
    return { refund: r.result.rule.refundDays, drafted: r.result.drafted, dl: DeadlineRules.list(caseData, { now: "2099-05-04" }).some(x => x.id === "cof-cancel") };
  });
  expect(out).toEqual({ refund: 20, drafted: "Notice of rescission", dl: true });
});
