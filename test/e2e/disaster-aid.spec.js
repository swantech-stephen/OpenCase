// Disaster assistance (#958): registration, a decision letter, a document as an exhibit, the appeal draft, agent tool.
const { test, expect, openApp } = require("./helpers");

test("disaster aid: registration, decision, document, appeal, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openDisasterAid(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Disaster assistance (FEMA)" });
  await dialog.getByLabel("Registration number").fill("123456789");
  await dialog.getByLabel("Registration number").blur();
  await dialog.getByLabel("Disaster number").fill("DR-4999");
  await dialog.getByLabel("Disaster number").blur();
  const soon = await page.evaluate(() => new Date(Date.now() - 20 * 86400000).toISOString().slice(0, 10));
  await dialog.getByLabel("New letter dated").fill(soon);
  await dialog.locator("[data-new-fema=reason]").selectOption("occupancy");
  await dialog.getByRole("button", { name: "Add decision letter" }).click();
  await expect(dialog.locator(".fema-entry")).toHaveCount(1);
  await expect(dialog.locator(".fema-badge")).toContainText("40 days left");
  await expect(dialog.locator(".fema-plain")).toContainText("main home");
  await dialog.getByLabel("Documents for D1").setInputFiles({ name: "utility-bill.txt", mimeType: "text/plain", buffer: Buffer.from("Electric bill, 12 Elm St") });
  await expect(dialog.locator(".fema-docs")).not.toContainText("none yet");
  const linked = await page.evaluate(() => CaseDocs.exhibits(caseData).filter(x => x.disasterAid?.id === "D1").length);
  expect(linked).toBe(1);
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft appeal" }).click();
  await expect(page.getByText(`Drafted "FEMA appeal: decision of ${soon}"`)).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("disaster_aid");
    const r = await T.run({ add_decisions: [{ letterOn: "2099-01-01", reason: "damage", result: "partial", amount: "800" }], update_decision: { id: "D1", appealedOn: "2099-01-02" }, draft: "file" }, ctx);
    return { n: r.result.record.decisions.length, kinds: r.result.status.map(s => s.kind), drafted: r.result.drafted, bad: (await T.run({ add_decisions: [{ letterOn: "2099-01-01", reason: "weather" }] }, ctx)).error, deadlines: DeadlineRules.list(caseData).filter(e => e.kind === "disaster-aid").map(e => e.id) };
  });
  expect(out).toEqual({ n: 2, kinds: ["appealed", "open"], drafted: "Request for my FEMA file: 123456789", bad: "reason is one of insurance, ownership, occupancy, identity, damage, duplicate, no-contact, other.", deadlines: ["fema-appeal-D2"] });
});
