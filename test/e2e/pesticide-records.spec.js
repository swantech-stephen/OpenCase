// Pesticide records (#1097): applicator, application, missing pieces, intervals, record sheet, agent tool.
const { test, expect, openApp } = require("./helpers");

test("pesticide records: application, missing, intervals, sheet, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); FarmLogs.addField(caseData, { name: "South 60", acres: 60 }); saveCaseState(); renderAll(); openPesticideRecords(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Pesticide records" });
  await dialog.getByLabel("Applied on").fill("2099-06-01");
  await dialog.getByLabel("Product applied").fill("Atrazine 4L");
  await dialog.getByLabel("Field applied").selectOption({ label: "South 60" });
  await dialog.getByRole("button", { name: "Add application" }).click();
  await expect(dialog.locator(".pa-summary")).toContainText("Record complete.");
  await dialog.getByLabel("Restricted-use product").check();
  await expect(dialog.locator(".pa-summary")).toContainText("Missing: EPA registration number, total amount applied, applicator's name, certification number");
  await dialog.getByLabel("EPA reg. no.").fill("100-497");
  await dialog.getByLabel("EPA reg. no.").blur();
  await dialog.getByLabel("Total applied").fill("15 gal");
  await dialog.getByLabel("Total applied").blur();
  await dialog.getByLabel("Certified applicator").fill("Pat Lane");
  await dialog.getByLabel("Certified applicator").blur();
  await dialog.getByLabel("Certification number").fill("C-5521");
  await dialog.getByLabel("Certification number").blur();
  await expect(dialog.locator(".pa-summary")).toContainText("Record complete.");
  await dialog.getByLabel("Pre-harvest interval (days)").fill("60");
  await dialog.getByLabel("Pre-harvest interval (days)").blur();
  await expect(dialog.locator(".pa-summary")).toContainText("Harvest on or after 2099-07-31");
  await expect(dialog.locator(".pa-warn")).toContainText("note the wind speed");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Print record sheet" }).click();
  await expect(page.getByText('Drafted "Pesticide application records"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("pesticide_records");
    const r = await T.run({ add_application: { on: "2099-06-03", product: "Glyphosate", crop: "Fence line" }, set: { certExpires: "2099-01-01" } }, ctx);
    return { added: r.result.added, missing: r.result.missing.PA2, bad: (await T.run({ add_application: { on: "June 3", product: "X" } }, ctx)).error, ids: DeadlineRules.list(caseData).filter(e => e.kind === "pesticide").map(e => e.id) };
  });
  expect(out.added).toBe("PA2");
  expect(out.missing).toEqual([]);
  expect(out.bad).toMatch(/date it was applied/);
  expect(out.ids).toEqual(["pest-cert"]);
});
