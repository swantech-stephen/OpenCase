// Bed bugs (#1063): place, notice, treatments, losses, documents, draft, agent tool.
const { test, expect, openApp } = require("./helpers");

test("bed bugs: place, notice, treatments, losses, documents, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openBedBugs(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Bed bugs" });
  await expect(dialog.locator(".bb-warn")).toContainText("Tell your landlord in writing");
  for (const [l, v] of [["Address", "12 Oak St"], ["Unit", "3B"], ["Landlord or manager", "Oak Mgmt"]]) { await dialog.getByLabel(l, { exact: true }).fill(v); await dialog.getByLabel(l, { exact: true }).blur(); }
  await dialog.getByLabel("Written notice on").fill("2099-04-11");
  await expect(dialog.locator(".bb-note")).toContainText("2099-04-18");
  await dialog.getByLabel("Treatment date").fill("2099-04-14");
  await dialog.getByLabel("Company", { exact: true }).fill("Super Spray");
  await dialog.getByLabel("Licensed company").uncheck();
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(dialog.locator(".bb-list").first()).toContainText("not a licensed company");
  await expect(dialog.locator(".bb-note")).toContainText("inspected or treated");
  await dialog.getByLabel("Result of T1").selectOption("returned");
  await expect(dialog.locator(".bb-warn")).toContainText("came back");
  await dialog.getByLabel("Belonging").fill("Mattress");
  await dialog.getByLabel("Cost", { exact: true }).fill("600");
  await dialog.getByRole("button", { name: "Add item" }).click();
  await expect(dialog.locator(".bb-total")).toContainText("$600.00");
  await dialog.getByLabel("Bed bug documents").setInputFiles({ name: "bugs.txt", mimeType: "text/plain", buffer: Buffer.from("photo") });
  await expect(dialog.locator(".bb-docs")).toContainText("Documents:");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: notice demanding treatment" }).click();
  await expect(page.getByText('Drafted "Bed bug notice: 12 Oak St"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("bed_bugs");
    const r = await T.run({ add_item: { what: "Couch", cost: 400 }, add_treatment: { on: "2099-04-30", company: "Bugs Away", followUpOn: "2099-05-14" }, draft: "complaint" }, ctx);
    return { total: r.result.analysis.total, drafted: r.result.drafted, bad: (await T.run({ set: { place: "tent" } }, ctx)).error, ids: DeadlineRules.list(caseData).filter(e => e.kind === "bed-bugs").map(e => e.id) };
  });
  expect(out).toEqual({ total: 100000, drafted: "Bed bug complaint: 12 Oak St", bad: "place is one of rental, hotel.", ids: ["bb-follow-T2"] });
});
