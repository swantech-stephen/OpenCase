// Sick pet from a seller (#1041): purchase, vet visits in and out of the window, certification, documents, draft, agent tool.
const { test, expect, openApp } = require("./helpers");

test("pet purchase: vet visits, windows, certification, documents, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openPetPurchase(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Sick pet from a seller" });
  const field = k => dialog.locator(`[data-pup-field="${k}"]`);
  const [bought, vet] = await page.evaluate(() => [-10, -4].map(n => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10)));
  for (const [k, v] of [["seller", "Pups R Us"], ["boughtOn", bought], ["price", "1200"]]) { await field(k).fill(v); await field(k).press("Tab"); }
  await expect(dialog.locator("h4").first()).toContainText("using common numbers");
  await dialog.locator("#pupDate").fill(vet);
  await dialog.getByLabel("Vet cost").fill("450");
  await dialog.getByLabel("Diagnosis").fill("Parvo");
  await dialog.getByLabel("Diagnosis").press("Enter");
  await expect(dialog.locator(".pup-list")).toContainText("in window");
  await expect(dialog.locator("h4").nth(1)).toContainText("$450.00");
  await expect(dialog.locator(".pup-warn")).toContainText("without a written vet certification");
  await dialog.locator('[data-pup-cert="V1"]').check();
  await expect(dialog.locator(".pup-warn")).not.toContainText("without a written vet certification");
  await dialog.getByLabel("Pet purchase documents").setInputFiles({ name: "vet.txt", mimeType: "text/plain", buffer: Buffer.from("vet record") });
  await expect(dialog.locator(".pup-docs")).toContainText("Documents:");
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData).filter(x => x.petPurchase).length)).toBe(1);
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: demand to seller" }).click();
  await expect(page.getByText("Drafted \"Demand to pet seller\"")).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("pet_purchase");
    const r = await T.run({ add_visit: { date: new Date().toISOString().slice(0, 10), diagnosis: "Hip dysplasia", congenital: true, cost: "300" }, draft: "claims" }, ctx);
    return { total: r.result.analysis.vetTotal, q: r.result.analysis.qualifying, drafted: r.result.drafted, bad: (await T.run({ set: { sellerKind: "farm" } }, ctx)).error,
      deadlines: DeadlineRules.list(caseData).filter(e => e.kind === "pet-purchase").map(e => e.id) };
  });
  expect(out).toEqual({ total: 75000, q: 2, drafted: "Small claims outline: sick pet", bad: expect.stringMatching(/sellerKind is one of/), deadlines: ["pup-illness"] });
});
