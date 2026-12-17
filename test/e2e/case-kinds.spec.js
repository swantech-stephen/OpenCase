// Case kinds (#790): guided start guesses the kind of case, stores the choice, and the last step opens its tool
const { test, expect, openApp } = require("./helpers");

test("guided start: what is your case about, then open its tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); caseData.wageClaim = { employer: "Acme", weeks: [{ id: "W1", weekOf: "2026-03-02", hours: 50, paid: 0 }] }; openGuidedStart(); });
  const dialog = page.locator("dialog.app-dialog");
  await dialog.getByRole("button", { name: "Start" }).click();
  const kind = dialog.getByLabel("What is your case about?");
  await expect(kind).toHaveValue("wages");
  await expect(dialog.getByText("already has unpaid wages details")).toBeVisible();
  await kind.selectOption("deposit");
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Next" }).click();
  expect(await page.evaluate(() => caseData.caseInfo.caseKind)).toBe("deposit");
  await dialog.getByRole("button", { name: "Next" }).click();
  await dialog.getByRole("button", { name: "Next" }).click();
  await dialog.getByRole("button", { name: "Open Security deposit" }).click();
  await expect(page.locator("dialog.app-dialog", { hasText: "Security deposit" }).first()).toBeVisible();

  const r = await page.evaluate(async () => {
    const ctx = { caseData, run: { mode: "agent" }, claimEdit: () => null, fail: error => ({ result: { error }, step: error }) };
    const set = await AgentTools.call("case_kind", { action: "set", kind: "eviction" }, ctx);
    const bad = await AgentTools.call("case_kind", { action: "set", kind: "space-law" }, ctx);
    const list = await AgentTools.call("case_kind", { action: "list" }, ctx);
    return { set: caseData.caseInfo.caseKind, bad: JSON.stringify(bad), n: JSON.stringify(list).includes("Debt collection") };
  });
  expect(r.set).toBe("eviction");
  expect(r.bad).toMatch(/Unknown kind/);
  expect(r.n).toBe(true);
});
