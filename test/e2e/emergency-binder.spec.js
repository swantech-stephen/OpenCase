// Emergency binder (#1116): sections with counts, what's missing, masked numbers, draft, agent tool.
const { test, expect, openApp } = require("./helpers");

test("emergency binder: sections, missing, masked draft, full numbers, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData();
    InsurancePolicies.add(caseData, { kind: "home", carrier: "Acme Mutual", number: "HO-12345678", agent: "Lee" });
    ImportantPapers.add(caseData, { kind: "will", where: "Fire safe" });
    saveCaseState(); renderAll(); openEmergencyBinder();
  });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Emergency binder" });
  await expect(dialog.locator("label", { hasText: "Insurance" }).locator(".eb-count")).toHaveText("1");
  await expect(dialog.locator(".eb-missing")).toContainText("no agent phone or email");
  await dialog.getByLabel("Whose binder").fill("Pat Smith");
  await dialog.getByRole("checkbox", { name: /Business/ }).uncheck();
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Make the binder" }).click();
  await expect(page.getByText('Drafted "Emergency binder: Pat Smith"')).toBeVisible();
  const masked = await page.evaluate(() => { const d = caseData.drafts?.find?.(x => x.title === "Emergency binder: Pat Smith") || Object.values(caseData.drafts || {}).flat().find(x => x && x.title === "Emergency binder: Pat Smith"); return d ? JSON.stringify(d) : document.querySelector("#pleadingModal")?.innerHTML || ""; });
  expect(masked).toContain("••••5678");
  expect(masked).not.toContain("12345678");
  expect(masked).not.toContain("<h3>Business</h3>");
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  expect(await page.evaluate(() => caseData.emergencyBinder)).toEqual({ owner: "Pat Smith", off: ["business"] });
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("emergency_binder");
    const r = await T.run({ sections: ["insurance"], full: true }, ctx);
    return { number: r.result.sections.insurance[0].number, keys: Object.keys(r.result.sections), drafted: r.result.drafted };
  });
  expect(out).toEqual({ number: "HO-12345678", keys: ["insurance"], drafted: null });
});
