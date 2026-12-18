// Get bail money back (#981): cash refund, bond collateral, documents, draft, agent tool.
const { test, expect, openApp } = require("./helpers");

test("bail refund: cash refund, bond collateral, documents, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openBailRefund(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Get bail money back" });
  for (const [l, v] of [["Defendant", "Sam Lee"], ["Case number", "CR-1"], ["Bail amount ($)", "2500"], ["Paid by", "Ana Lee"]]) { await dialog.getByLabel(l, { exact: true }).fill(v); await dialog.getByLabel(l, { exact: true }).blur(); }
  await expect(dialog.locator(".bal-warn")).toContainText("Ana Lee paid the bail");
  await dialog.getByLabel("Outcome").selectOption("dismissed");
  await dialog.getByLabel("Date", { exact: true }).fill("2099-04-01");
  await dialog.getByLabel("Date", { exact: true }).blur();
  await expect(dialog.locator(".bal-total")).toContainText("$2,500.00 · follow up by 2099-05-01");
  await dialog.getByLabel("Bail documents").setInputFiles({ name: "receipt.txt", mimeType: "text/plain", buffer: Buffer.from("Bail receipt") });
  await expect(dialog.locator(".bal-docs")).toContainText("Documents:");
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData).filter(x => x.bailRefund?.caseNumber === "CR-1").length)).toBe(1);
  await dialog.getByRole("button", { name: "Draft: ask the clerk for the refund" }).click();
  await expect(page.getByText('Drafted "Bail refund request: CR-1"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  await dialog.getByLabel("Kind").selectOption("surety");
  await dialog.getByLabel("Bond company", { exact: true }).fill("Quick Bail");
  await dialog.getByLabel("Bond company", { exact: true }).blur();
  await dialog.getByLabel("Collateral", { exact: true }).fill("Car title");
  await dialog.getByLabel("Collateral value ($)").fill("8000");
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(dialog.locator(".bal-list")).toContainText("C1 · Car title · $8,000.00");
  await expect(dialog.locator(".bal-warn")).toContainText("Still held: C1");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("bail_refund");
    const r = await T.run({ set: { collateralAskedOn: "2099-05-05" }, draft: "collateral" }, ctx);
    return { drafted: r.result.drafted, bad: (await T.run({ set: { kind: "gold" } }, ctx)).error, deadlines: DeadlineRules.list(caseData).filter(e => e.kind === "bail-refund").map(e => [e.id, e.due]) };
  });
  expect(out).toEqual({ drafted: "Collateral demand: Quick Bail", bad: "kind is one of cash, surety, property.", deadlines: [["bal-collateral", "2099-05-19"]] });
});
