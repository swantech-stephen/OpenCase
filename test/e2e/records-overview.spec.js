// Records overview (#1114): every area with counts and flags, flagged first, Open goes to the area, menu groups, agent tool.
const { test, expect, openApp } = require("./helpers");

test("records overview: counts, flags first, open an area, menu groups, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData();
    InsurancePolicies.add(caseData, { kind: "home", carrier: "Acme Mutual" });
    saveCaseState(); renderAll(); openRecordsOverview();
  });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Records overview" });
  const flagged = dialog.locator("h4", { hasText: "Needs a look" });
  await expect(flagged).toBeVisible();
  const ins = dialog.locator("[data-ro-area=insurance]");
  await expect(ins).toHaveClass(/ro-flagged/);
  await expect(ins).toContainText("1 entry");
  await expect(ins).toContainText("declarations page");
  await expect(dialog.locator("h4", { hasText: "Everyday" })).toBeVisible();
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await ins.getByRole("button", { name: "Open Insurance policies" }).click();
  await expect(page.locator("dialog.app-dialog", { hasText: "Every policy in one place" })).toBeVisible();
  await expect(dialog).toHaveCount(0);
  const menu = await page.evaluate(() => [...document.querySelectorAll("details[data-records-only] .menu-heading")].map(h => h.textContent));
  expect(menu).toEqual(["Everyday", "Home and vehicles", "Money and work", "Business", "Farm"]);
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("records_overview");
    const all = await T.run({}, ctx), one = await T.run({ area: "insurance" }, ctx), bad = await T.run({ area: "nope" }, ctx);
    return { n: all.result.areas.length, first: all.result.areas[0].id, one: one.result.areas.length, bad: bad.error, edits: T.edits };
  });
  expect(out.n).toBeGreaterThan(10);
  expect(out.first).toBe("insurance");
  expect(out.one).toBe(1);
  expect(out.bad).toContain("No records area");
  expect(out.edits).toBe(false);
});

test("records matter: Your records on the Overview tab, hidden on a lawsuit", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData();
    MatterType.set(caseData, "farm");
    InsurancePolicies.add(caseData, { kind: "farm", carrier: "Acme Mutual" });
    saveCaseState(); renderAll(); setWorkspaceTab("overview");
  });
  const home = page.locator("#recordsHomeSection");
  await expect(home).toBeVisible();
  await expect(home.locator(".rh-flag")).toContainText("Insurance policies");
  await expect(home.locator(".rh-chip", { hasText: "Pesticide records" })).toBeVisible();
  if (process.env.SHOT2) await home.screenshot({ path: process.env.SHOT2 });
  await home.locator(".rh-chip", { hasText: "Insurance policies" }).click();
  await expect(page.locator("dialog.app-dialog", { hasText: "Every policy in one place" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.evaluate(() => { MatterType.set(caseData, "lawsuit"); renderAll(); });
  await expect(home).toBeHidden();
});
