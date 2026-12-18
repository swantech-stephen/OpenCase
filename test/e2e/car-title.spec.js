// Car title or registration (#1036): vehicle, sale, tag, lien, brand, contacts, documents, draft, agent tool.
const { test, expect, openApp } = require("./helpers");

test("car title: late title, tag, brand, documents, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openCarTitle(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Car title or registration" });
  const field = k => dialog.locator(`[data-ctt-field="${k}"]`);
  const [bought, tag] = await page.evaluate(() => [-45, 5].map(n => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10)));
  for (const [k, v] of [["vin", "1HGCM82633A004352"], ["seller", "Lot Motors"], ["boughtOn", bought], ["tagExpires", tag]]) { await field(k).fill(v); await field(k).press("Tab"); }
  await expect(dialog.locator("h4").first()).toContainText("title late");
  await expect(dialog.locator("h4").first()).toContainText("tag runs out soon");
  await field("brand").selectOption("flood");
  await expect(dialog.locator(".ctt-warn")).toContainText("branded flood");
  await dialog.locator("#cttDate").fill(bought);
  await dialog.getByLabel("What they said").fill("Title is at the bank");
  await dialog.getByLabel("What they said").press("Enter");
  await expect(dialog.locator(".ctt-list")).toContainText("C1");
  await dialog.getByLabel("Car title documents").setInputFiles({ name: "bill-of-sale.txt", mimeType: "text/plain", buffer: Buffer.from("bill of sale") });
  await expect(dialog.locator(".ctt-docs")).toContainText("Documents:");
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData).filter(x => x.carTitle).length)).toBe(1);
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: deliver the title" }).click();
  await expect(page.getByText("Drafted \"Demand to deliver the title\"")).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("car_title");
    const r = await T.run({ set: { disclosed: true }, draft: "complaint" }, ctx);
    return { hidden: r.result.analysis.hiddenBrand, drafted: r.result.drafted, bad: (await T.run({ set: { status: "lost" } }, ctx)).error,
      deadlines: DeadlineRules.list(caseData).filter(e => e.kind === "car-title").map(e => e.id) };
  });
  expect(out).toEqual({ hidden: false, drafted: "Car title complaint", bad: expect.stringMatching(/status is one of/), deadlines: ["ctt-tag"] });
});
