// Debt relief company fees (#1022): contract, debts, fees with flags, documents, draft, agent tool.
const { test, expect, openApp } = require("./helpers");

test("debt relief: early fees and held funds, documents, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openDebtRelief(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Debt relief company fees" });
  await dialog.getByLabel("Company").fill("Relief Co");
  await dialog.getByLabel("Fee in contract").fill("20");
  await dialog.getByLabel("Creditor").fill("Bank A");
  await dialog.getByLabel("Amount enrolled").fill("1000");
  await dialog.locator('[data-drf-act="debt"]').click();
  await expect(dialog.locator(".drf-list").first()).toContainText("D1 Bank A: $1,000.00");
  await dialog.getByLabel("Fee date").fill("2026-03-01");
  await dialog.getByLabel("Fee amount").fill("300");
  await dialog.getByLabel("For debt").selectOption("D1");
  await dialog.locator('[data-drf-act="fee"]').click();
  await expect(dialog.locator(".drf-list").nth(1)).toContainText("before settlement");
  await expect(dialog.locator(".drf-list").first()).toContainText("fees above contract");
  await dialog.locator('[data-drf-id="D1"][data-drf-field="status"]').selectOption("sued");
  await expect(dialog.locator(".drf-warn")).toContainText("Answer the lawsuit");
  await dialog.getByLabel("Canceled on").fill("2026-01-05");
  await dialog.getByLabel("Account balance").fill("900");
  await dialog.getByLabel("Account balance").press("Tab");
  await expect(dialog.locator(".drf-total")).toContainText("account funds not released");
  await dialog.getByLabel("Debt relief documents").setInputFiles({ name: "contract.txt", mimeType: "text/plain", buffer: Buffer.from("Contract") });
  await expect(dialog.locator(".drf-docs")).toContainText("Documents:");
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData).filter(x => x.debtRelief?.company === "Relief Co").length)).toBe(1);
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: release account funds" }).click();
  await expect(page.getByText("Drafted \"Dedicated account release")).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("debt_relief");
    const r = await T.run({ add_fee: { date: "2026-02-01", amount: 50 }, draft: "cancel" }, ctx);
    return { early: r.result.analysis.early, drafted: r.result.drafted, bad: (await T.run({ set: { kind: "loan" } }, ctx)).error,
      deadlines: DeadlineRules.list(caseData).filter(e => e.kind === "debt-relief").map(e => e.id) };
  });
  expect(out).toEqual({ early: ["F2", "F1"], drafted: "Cancellation and refund demand: Relief Co", bad: expect.stringMatching(/settlement or repair/), deadlines: ["drf-release"] });
});
