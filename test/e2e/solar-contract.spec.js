// Solar or home energy contract (#992): contract, cancel window, problems, bills, documents, draft, agent tool.
const { test, expect, openApp } = require("./helpers");

test("solar contract: cancel window, problems, bills, documents, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openSolarContract(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Solar or home energy contract" });
  await dialog.getByLabel("Company", { exact: true }).fill("SunCo");
  await dialog.getByLabel("Company", { exact: true }).blur();
  await dialog.getByLabel("Signed on").fill("2099-03-06");
  await dialog.getByLabel("Signed on").blur();
  await expect(dialog.locator(".slr-total").first()).toContainText("Cancel by midnight 2099-03-10");
  await dialog.getByLabel("Installed but not turned on").check();
  await expect(dialog.locator(".slr-warn")).toContainText("permission to operate");
  await dialog.getByLabel("Monthly payment ($)").fill("180");
  await dialog.getByLabel("Monthly payment ($)").blur();
  await dialog.getByLabel("Bill month").fill("2099-05");
  await dialog.getByRole("button", { name: "Add month" }).click();
  await dialog.getByLabel("Utility bill 2099-05").fill("120");
  await dialog.getByLabel("Utility bill 2099-05").blur();
  await dialog.getByLabel("Made 2099-05").fill("450");
  await dialog.getByLabel("Made 2099-05").blur();
  await dialog.getByLabel("Promised 2099-05").fill("900");
  await dialog.getByLabel("Promised 2099-05").blur();
  await expect(dialog.locator(".slr-total").last()).toContainText("$300.00");
  await expect(dialog.locator(".slr-total").last()).toContainText("made 50% of the promised power");
  await dialog.getByLabel("Solar contract documents").setInputFiles({ name: "contract.txt", mimeType: "text/plain", buffer: Buffer.from("Solar purchase agreement") });
  await expect(dialog.locator(".slr-docs")).toContainText("Documents:");
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData).filter(x => x.solarContract?.company === "SunCo").length)).toBe(1);
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: cancel" }).click();
  await expect(page.getByText('Drafted "Notice of cancellation: SunCo"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("solar_contract");
    const r = await T.run({ set: { lender: "GreenLend", demandSentOn: "2099-06-01", problems: { underproducing: true } }, add_bill: { month: "2099-06", utility: "100", produced: "500", promised: "900" }, draft: "lender" }, ctx);
    return { pct: r.result.analysis.productionPct, drafted: r.result.drafted, bad: (await T.run({ set: { deal: "barter" } }, ctx)).error, deadlines: DeadlineRules.list(caseData).filter(e => e.kind === "solar-contract").map(e => [e.id, e.due]).sort() };
  });
  expect(out).toEqual({ pct: 53, drafted: "Dispute to lender: GreenLend", bad: "deal is one of loan, lease, ppa, cash.", deadlines: [["slr-answer", "2099-07-01"], ["slr-cancel", "2099-03-10"]] });
});
