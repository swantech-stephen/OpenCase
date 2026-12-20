// Insurance declarations pages (#1192): read a policy's declarations page, fix a line, confirm into the policy
// (renewal on the calendar), "Which policy?" quoting the coverage, and the agent tool.
const { test, expect, openApp } = require("./helpers");

const DEC = `HOMEOWNERS POLICY DECLARATIONS
Granite State Mutual Insurance Company
Named Insured: Jordan Q. Sample
Policy Number: HO-4471-2290
Policy Period: 03/15/2026 to 03/15/2027
Coverage A - Dwelling $325,000 $1,000
Coverage B - Other Structures $32,500
Coverage C - Personal Property $162,500
Total Annual Premium $1,842.00
HO 04 95 01 14 Water Back-Up and Sump Discharge or Overflow`;

test("insurance declarations: read, fix, confirm, which policy, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(dec => {
    caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data));
    caseData.exhibits = [...(caseData.exhibits || []), { id: "Dec page", pages: [{ rawText: dec }] }];
    normalizeCaseData(); window.aiAvailable = false; saveCaseState(); renderAll(); openInsurancePolicies();
  }, DEC);
  const dialog = page.locator("dialog.app-dialog", { hasText: "Insurance policies" });
  await dialog.getByLabel("Policy kind").selectOption("home");
  await dialog.getByLabel("Insurance company").fill("Granite");
  await dialog.getByRole("button", { name: "Add policy" }).click();
  const sec = dialog.locator("section.idc");
  const idx = await page.evaluate(() => CaseDocs.exhibits(caseData).findIndex(x => /Water Back-Up/.test(x.pages?.[0]?.rawText || "")));
  await sec.locator("[data-idc-pick]").selectOption(String(idx));
  await sec.getByRole("button", { name: "Read it" }).click();
  await expect(sec.locator("#idc-number")).toHaveValue("HO-4471-2290");
  await expect(sec.locator("#idc-end")).toHaveValue("2027-03-15");
  await expect(sec.getByLabel("Limit for Coverage A - Dwelling")).toHaveValue("$325,000");
  await expect(sec.locator(".idc-end")).toContainText("Water Back-Up");
  await sec.getByLabel("Limit for Coverage B - Other Structures").fill("$35,000");
  await sec.getByLabel("Limit for Coverage B - Other Structures").blur();
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await sec.getByRole("button", { name: "Confirm and fill the policy" }).click();
  await expect(page.getByText(/Filled the policy: .*renewal date/)).toBeVisible();
  const pol = await page.evaluate(() => InsurancePolicies.list(caseData)[0]);
  expect([pol.number, pol.renewsOn, pol.premium]).toEqual(["HO-4471-2290", "2027-03-15", 184200]);
  expect(pol.limits).toContain("Coverage B - Other Structures: $35,000");
  expect(await page.evaluate(() => DeadlineRules.list(caseData).some(d => String(d.id).startsWith("ip-renew") && d.due === "2027-03-15"))).toBe(true);
  await expect(dialog.locator(".idc-ok")).toContainText("Confirmed");
  await dialog.locator("#idcAsk").fill("a tree fell on the garage");
  await dialog.locator("#idcAsk").press("Enter");
  await expect(dialog.locator(".idc-answer")).toContainText("Coverage B - Other Structures");
  await expect(dialog.locator(".idc-answer")).toContainText("depends on the whole policy");
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("insurance_policies");
    const w = await T.run({ which_policy: "my basement flooded from a sewer backup" }, ctx);
    return w.result.which_policy.matches.map(m => m.coverage).join(" | ");
  });
  expect(out).toMatch(/Water Back-Up/);
});
