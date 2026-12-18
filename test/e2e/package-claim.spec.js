// Lost or damaged package (#1018): shipments with claim windows and flags, documents, draft, agent tool.
const { test, expect, openApp } = require("./helpers");

test("package claim: claim window and flags, documents, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openPackageClaim(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Lost or damaged package" });
  await dialog.getByLabel("Paid with").selectOption("credit");
  await dialog.locator("#pkgCarrier").selectOption("ups");
  await dialog.getByLabel("Tracking number").fill("1Z999");
  await dialog.getByLabel("Seller", { exact: true }).fill("TV Mart");
  await dialog.getByLabel("Item", { exact: true }).fill("Television");
  await dialog.getByLabel("Value", { exact: true }).fill("400");
  await dialog.getByLabel("Expected").fill("2026-01-05");
  await dialog.locator('[data-pkg-act="shipment"]').click();
  await expect(dialog.locator(".pkg-list")).toContainText("UPS 1Z999: Television from TV Mart, $400.00");
  const field = f => dialog.locator(`[data-pkg-id="S1"][data-pkg-field="${f}"]`);
  await field("problem").selectOption("misdelivered");
  await expect(dialog.locator(".pkg-list")).toContainText("window passed");
  await expect(dialog.locator(".pkg-list")).toContainText("above coverage");
  await field("sellerAnswer").selectOption("refused");
  await expect(dialog.locator(".pkg-list")).toContainText("seller won't refund");
  await expect(dialog.locator(".pkg-warn")).toContainText("credit card dispute for goods not received");
  await field("proof").check();
  await expect(dialog.locator(".pkg-warn")).not.toContainText("keep proof of value");
  await dialog.getByLabel("Package documents").setInputFiles({ name: "tracking.txt", mimeType: "text/plain", buffer: Buffer.from("Delivered") });
  await expect(dialog.locator(".pkg-docs")).toContainText("Documents:");
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData).filter(x => x.packageClaim?.tracking === "1Z999").length)).toBe(1);
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: card dispute" }).click();
  await expect(page.getByText("Drafted \"Card dispute: TV Mart\"")).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("package_claim");
    const r = await T.run({ add_shipment: { carrier: "usps", tracking: "9400", item: "Boots", value: 90, shippedOn: "2099-01-01", problem: "lost" }, draft: "carrier", shipment: "S2" }, ctx);
    return { id: r.result.record.shipments[1].id, drafted: r.result.drafted, bad: (await T.run({ update_shipment: { id: "S2", carrier: "pony" } }, ctx)).error,
      deadlines: DeadlineRules.list(caseData).filter(e => e.kind === "package-claim").map(e => [e.id, e.due]) };
  });
  expect(out).toEqual({ id: "S2", drafted: "Package claim: USPS 9400", bad: expect.stringMatching(/carrier is one of/), deadlines: expect.arrayContaining([["pkg-S2-claim", "2099-03-02"]]) });
});
