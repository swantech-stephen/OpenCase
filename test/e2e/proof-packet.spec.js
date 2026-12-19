// Proof packet (#1124): find records about a problem across areas, pick some, draft and CSV, agent tool.
const { test, expect, openApp } = require("./helpers");

test("proof packet: find, pick, draft, csv, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData();
    MatterType.set(caseData, "farm");
    Payments.add(caseData, [{ date: "2026-02-01", description: "Deposit Valley Grain Co", amount: 410000, kind: "deposit" }, { date: "2026-01-10", description: "Fuel", amount: 9000, kind: "payment" }]);
    caseData.farmMarketing = { contracts: [{ id: "MC1", buyer: "Valley Grain Co", commodity: "corn", quantity: 1000, unit: "bu" }], settlements: [{ id: "MS1", contractId: "MC1", on: "2026-01-30", gross: 450000, discounts: 40000 }] };
    caseData.testify = [{ id: "T1", createdAt: "2026-01-25T10:00:00Z", text: "Scale ticket shows 980 bu, they paid for 900" }];
    saveCaseState(); renderAll(); openProofPacket();
  });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Proof packet" });
  await dialog.getByLabel("Words to look for").fill("valley grain, scale ticket");
  await expect(dialog.locator(".pp-list li")).toHaveCount(4);
  await expect(dialog.locator(".pp-list")).not.toContainText("Fuel");
  await dialog.getByLabel("Title").fill("Valley Grain short pay");
  await dialog.locator(".pp-list li", { hasText: "Scale ticket" }).getByRole("checkbox").check();
  await dialog.locator(".pp-list li", { hasText: "Settlement" }).getByRole("checkbox").check();
  await expect(dialog.locator(".pp-bar")).toContainText("2 picked");
  await expect(dialog.locator(".pp-sum")).toContainText("2 records from 2026-01-25 to 2026-01-30");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  const dl = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Download CSV" }).click();
  expect((await dl).suggestedFilename()).toBe("valley-grain-short-pay.csv");
  await dialog.getByRole("button", { name: "Put in a draft" }).click();
  await expect(page.getByText('Drafted "Valley Grain short pay" with 2 records.')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("proof_packet");
    const r = await T.run({ query: "valley grain" }, ctx), bad = await T.run({ from: "soon" }, ctx);
    return { count: r.result.count, picked: caseData.proofPacket.picked, bad: bad.error };
  });
  expect(out.count).toBe(3);
  expect(out.picked).toEqual([]);
  expect(out.bad).toContain("YYYY-MM-DD");
});
