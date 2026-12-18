// Property seized by police (#989): seizure, items, claim deadline, documents, draft, agent tool.
const { test, expect, openApp } = require("./helpers");

test("forfeiture: seizure, items, claim deadline, documents, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openForfeiture(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Property seized by police" });
  await dialog.getByLabel("Agency", { exact: true }).fill("County Sheriff");
  await dialog.getByLabel("Agency", { exact: true }).blur();
  await dialog.getByLabel("Item taken").fill("$4,200 in cash");
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(dialog.locator(".frf-item")).toContainText("P1 · $4,200 in cash");
  await dialog.getByLabel("Value ($)").fill("4200");
  await dialog.getByLabel("Value ($)").blur();
  await expect(dialog.locator(".frf-total").first()).toContainText("$4,200.00 still held");
  await dialog.locator('select[data-frf="charged"]').selectOption("pending");
  await expect(dialog.locator(".frf-warn")).toContainText("defense lawyer");
  await dialog.getByLabel("Notice dated").fill("2099-05-01");
  await dialog.getByLabel("Notice dated").blur();
  await expect(dialog.locator(".frf-total").last()).toContainText("File the claim by 2099-05-31");
  await dialog.getByLabel("Forfeiture documents").setInputFiles({ name: "receipt.txt", mimeType: "text/plain", buffer: Buffer.from("Property receipt: US currency") });
  await expect(dialog.locator(".frf-docs")).toContainText("Documents:");
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData).filter(x => x.forfeiture?.agency === "County Sheriff").length)).toBe(1);
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: claim" }).click();
  await expect(page.getByText('Drafted "Claim to seized property"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("forfeiture");
    const r = await T.run({ set: { claimDays: 35 }, add_item: { what: "Truck", kind: "vehicle", value: "9000" }, draft: "hardship" }, ctx);
    return { value: r.result.analysis.value, drafted: r.result.drafted, bad: (await T.run({ add_item: { what: "x", kind: "boat" } }, ctx)).error, deadlines: DeadlineRules.list(caseData).filter(e => e.kind === "forfeiture").map(e => [e.id, e.due]) };
  });
  expect(out).toEqual({ value: 1320000, drafted: "Hardship release request", bad: "kind is one of cash, vehicle, phone, jewelry, home, other.", deadlines: [["frf-claim", "2099-06-05"]] });
});
