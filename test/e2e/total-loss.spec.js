// Total-loss offer (#960): the offer, comparables, a report error with proof as an exhibit, the counteroffer, agent tool.
const { test, expect, openApp } = require("./helpers");

test("total loss: offer, comparables, report error, proof, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openTotalLoss(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Total-loss offer" });
  await dialog.getByLabel("Claim number").fill("CL-9");
  await dialog.getByLabel("Claim number").blur();
  await dialog.getByLabel("Offer ($)").fill("14000");
  await dialog.getByLabel("Offer ($)").blur();
  await dialog.getByLabel("Deductible ($)").fill("500");
  await dialog.getByLabel("Deductible ($)").blur();
  await dialog.getByLabel("Mileage").fill("40000");
  await dialog.getByLabel("Mileage").blur();
  for (const [d, p, m] of [["2021 CR-V EX-L, dealer", "16000", "39000"], ["2021 CR-V EX-L, private", "15500", "42000"], ["2021 CR-V EX-L, dealer 2", "17000", "41000"]]) {
    await dialog.getByLabel("New comparable", { exact: true }).fill(d);
    await dialog.getByLabel("New comparable price").fill(p);
    await dialog.getByLabel("New comparable miles").fill(m);
    await dialog.getByRole("button", { name: "Add comparable" }).click();
  }
  await expect(dialog.locator(".tlv-table tbody tr")).toHaveCount(3);
  await expect(dialog.locator(".tlv-info")).toContainText("Comparables' median $16,000.00 vs offer $14,000.00 · $2,000.00 more (14.3%)");
  await expect(dialog.locator(".tlv-info")).toContainText("Ask for $15,500.00");
  await dialog.getByLabel("New report error").fill("Wrong trim");
  await dialog.getByRole("button", { name: "Add error" }).click();
  await dialog.getByLabel("Proof for Wrong trim").setInputFiles({ name: "window-sticker.txt", mimeType: "text/plain", buffer: Buffer.from("Monroney: EX-L, tech package") });
  await expect(dialog.locator(".tlv-docs")).not.toContainText("none yet");
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData).filter(x => x.totalLoss?.id === "E1").length)).toBe(1);
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: counteroffer" }).click();
  await expect(page.getByText('Drafted "Total-loss counteroffer: CL-9"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("total_loss");
    const r = await T.run({ set: { respondBy: "2099-01-01", taxRate: "5" }, add_comps: [{ desc: "D", price: "18000" }], draft: "appraisal" }, ctx);
    return { median: r.result.analysis.median, drafted: r.result.drafted, bad: (await T.run({ add_comps: [{ desc: "no price" }] }, ctx)).error, deadlines: DeadlineRules.list(caseData).filter(e => e.kind === "total-loss").map(e => e.id) };
  });
  expect(out).toEqual({ median: 1650000, drafted: "Demand for appraisal: CL-9", bad: "Add the asking price of the comparable car.", deadlines: ["tlv-respond"] });
});
