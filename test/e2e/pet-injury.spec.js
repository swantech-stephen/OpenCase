// Pet hurt in someone's care (#972): pet and provider, timeline, costs, documents, draft, agent tool.
const { test, expect, openApp } = require("./helpers");

test("pet injury: pet, provider, timeline, costs, documents, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openPetInjury(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Pet hurt in someone's care" });
  for (const [l, v] of [["Pet's name", "Rex"], ["Species", "Dog"], ["Provider", "Main St Vet"]]) { await dialog.getByLabel(l, { exact: true }).fill(v); await dialog.getByLabel(l, { exact: true }).blur(); }
  await dialog.getByLabel("Outcome").selectOption("died");
  await expect(dialog.locator(".vet-warn")).toContainText("necropsy");
  await dialog.getByLabel("Event date").fill("2099-01-05");
  await dialog.getByLabel("Event", { exact: true }).fill("Dropped off for dental cleaning");
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(dialog.locator(".vet-list")).toContainText("2099-01-05 · Dropped off");
  for (const [l, v] of [["Vet bills ($)", "1200"], ["Pet's value ($)", "800"]]) { await dialog.getByLabel(l).fill(v); await dialog.getByLabel(l).blur(); }
  await expect(dialog.locator(".vet-total")).toContainText("$2,000.00");
  await dialog.getByLabel("Pet injury documents").setInputFiles({ name: "invoice.txt", mimeType: "text/plain", buffer: Buffer.from("Invoice: dental") });
  await expect(dialog.locator(".vet-docs")).toContainText("Documents:");
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData).filter(x => x.petInjury?.pet === "Rex").length)).toBe(1);
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: demand letter" }).click();
  await expect(page.getByText('Drafted "Demand letter: Main St Vet"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("pet_injury");
    const r = await T.run({ set: { recordsAskedOn: "2099-01-10" }, draft: "board" }, ctx);
    return { total: r.result.analysis.total, drafted: r.result.drafted, bad: (await T.run({ set: { providerType: "wizard" } }, ctx)).error, deadlines: DeadlineRules.list(caseData).filter(e => e.kind === "pet-injury").map(e => [e.id, e.due]) };
  });
  expect(out).toEqual({ total: 200000, drafted: "Veterinary board complaint: Main St Vet", bad: "providerType is one of vet, groomer, boarding, daycare, trainer, other.", deadlines: [["vet-records", "2099-01-24"]] });
});
