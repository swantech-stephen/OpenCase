// Child care provider dispute (#1035): contract, charges after notice, incidents, documents, draft, agent tool.
const { test, expect, openApp } = require("./helpers");

test("child care: charges after notice, deposit, incident, documents, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openChildCareProvider(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Child care provider dispute" });
  const field = k => dialog.locator(`[data-ccp-field="${k}"]`);
  for (const [k, v] of [["name", "Little Steps"], ["noticeDays", "14"], ["deposit", "300"], ["withdrewOn", "2026-11-01"], ["lastDay", "2026-11-14"]]) { await field(k).fill(v); await field(k).press("Tab"); }
  await expect(dialog.locator(".ccp-warn")).toContainText("$300.00 of the $300.00 deposit not returned");
  await dialog.locator("#ccpWeek").fill("2026-11-16");
  await dialog.getByLabel("Billed").fill("250");
  await dialog.getByLabel("Billed").press("Enter");
  await expect(dialog.locator(".ccp-list").first()).toContainText("W1 week of 2026-11-16: $250.00 after notice");
  await dialog.locator('[data-ccp-id="W1"][data-ccp-flag="paid"]').check();
  await expect(dialog.locator(".ccp-total")).toContainText("$550.00");
  await dialog.locator("#ccpIncDate").fill("2026-10-01");
  await dialog.getByLabel("What happened").fill("Bitten on the arm");
  await dialog.getByLabel("What happened").press("Enter");
  await dialog.locator('[data-ccp-id="I1"][data-ccp-flag="injured"]').check();
  await expect(dialog.locator(".ccp-list").nth(1)).toContainText("no written report");
  await dialog.getByLabel("Child care documents").setInputFiles({ name: "contract.txt", mimeType: "text/plain", buffer: Buffer.from("contract") });
  await expect(dialog.locator(".ccp-docs")).toContainText("Documents:");
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData).filter(x => x.childCareProvider).length)).toBe(1);
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: demand for money back" }).click();
  await expect(page.getByText("Drafted \"Child care demand\"")).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("child_care_provider");
    const day = new Date().toISOString().slice(0, 10);
    const r = await T.run({ set: { demandOn: day }, update_item: { id: "I1", report: true }, draft: "complaint" }, ctx);
    return { noReport: r.result.analysis.noReport, drafted: r.result.drafted, bad: (await T.run({ add_charge: { weekOf: "soon", amount: "1" } }, ctx)).error,
      deadlines: DeadlineRules.list(caseData).filter(e => e.kind === "child-care-provider").map(e => e.id) };
  });
  expect(out).toEqual({ noReport: [], drafted: "Child care licensing complaint", bad: expect.stringMatching(/weekOf should be/), deadlines: ["ccp-demand"] });
});
