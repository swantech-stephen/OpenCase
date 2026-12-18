// Home or renters insurance claim (#1030): policy, claim, inventory with flags, documents, draft, agent tool.
const { test, expect, openApp } = require("./helpers");

test("property claim: windows, depreciation owed, documents, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openPropertyClaim(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Home or renters insurance claim" });
  await dialog.getByLabel("Insurer").fill("Acme Mutual");
  await dialog.getByLabel("Insurer").press("Tab");
  await dialog.locator('[data-prc="kind"]').selectOption("renters");
  await dialog.getByLabel("Loss date").fill("2026-06-01");
  await dialog.getByLabel("Cause").selectOption("fire");
  await dialog.getByLabel("Reported on").fill("2026-06-02");
  await dialog.getByLabel("Suit limit").fill("1");
  await dialog.getByLabel("Suit limit").press("Enter");
  await expect(dialog.locator(".prc-total")).toContainText("no acknowledgment");
  await dialog.locator("#prcWhat").fill("Television");
  await dialog.locator("#prcRcv").fill("900");
  await dialog.locator("#prcRcv").press("Enter");
  await expect(dialog.locator(".prc-list")).toContainText("I1 Television: $900.00");
  await dialog.locator('[data-prc-id="I1"][data-prc-field="paid"]').fill("500");
  await dialog.locator('[data-prc-id="I1"][data-prc-field="held"]').fill("200");
  await dialog.locator('[data-prc-id="I1"][data-prc-field="replaced"]').check();
  await expect(dialog.locator(".prc-list")).toContainText("depreciation owed");
  await expect(dialog.locator(".prc-warn")).toContainText("$200.00 of depreciation held back");
  await dialog.getByLabel("Decision").selectOption("partial");
  await expect(dialog.getByRole("button", { name: "Draft: appraisal demand" })).toBeVisible();
  await dialog.getByLabel("Insurance claim documents").setInputFiles({ name: "photos.txt", mimeType: "text/plain", buffer: Buffer.from("photos") });
  await expect(dialog.locator(".prc-docs")).toContainText("Documents:");
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData).filter(x => x.propertyClaim).length)).toBe(1);
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: proof of loss" }).click();
  await expect(page.getByText("Drafted \"Proof of loss: Acme Mutual\"")).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("property_claim");
    const r = await T.run({ add_item: { what: "Couch", rcv: 1500, paid: 1000 }, draft: "complaint" }, ctx);
    return { short: r.result.analysis.short, drafted: r.result.drafted, bad: (await T.run({ set: { kind: "car" } }, ctx)).error,
      deadlines: DeadlineRules.list(caseData).filter(e => e.kind === "property-claim").map(e => e.id) };
  });
  expect(out).toEqual({ short: ["I1", "I2"], drafted: "Insurance department complaint: Acme Mutual", bad: expect.stringMatching(/home, renters, condo/), deadlines: ["prc-ack", "prc-suit"] });
});
