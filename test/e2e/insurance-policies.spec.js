// Insurance policies (#1110): add a policy, details, renewal, claim, deadline, summary, agent tool.
const { test, expect, openApp } = require("./helpers");

test("insurance policies: policy, renewal, claim, deadline, summary, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openInsurancePolicies(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Insurance policies" });
  await dialog.getByLabel("Policy kind").selectOption("farm");
  await dialog.getByLabel("Insurance company").fill("Acme Farm Mutual");
  await dialog.getByRole("button", { name: "Add policy" }).click();
  await expect(dialog.locator(".ip-warn")).toContainText("Farm (Acme Farm Mutual): add the declarations page");
  const next = await page.evaluate(() => { const d = new Date(); d.setUTCDate(d.getUTCDate() + 10); return d.toISOString().slice(0, 10); });
  await dialog.locator("[data-ipf=renewsOn]").fill(next);
  await dialog.locator("[data-ipf=renewsOn]").blur();
  await dialog.locator("[data-ipf=premium]").fill("2400");
  await dialog.locator("[data-ipf=premium]").blur();
  await dialog.locator("[data-ipf=limits]").fill("Barns $250,000");
  await dialog.locator("[data-ipf=limits]").blur();
  await expect(dialog.locator(".ip-warn")).toContainText(`renews ${next}`);
  await expect(dialog.locator(".ip-summary")).toContainText("1 policy · about $2,400.00 a year");
  expect(await page.evaluate(() => DeadlineRules.list(caseData).filter(d => String(d.id).startsWith("ip-renew")).length)).toBe(1);
  await dialog.getByLabel("Claim date").fill("2026-04-01");
  await dialog.getByLabel("Claim for").fill("Wind damage to barn roof");
  await dialog.getByRole("button", { name: "Add claim" }).click();
  await expect(dialog.locator(".ip-summary")).toContainText("1 open claim");
  await dialog.getByLabel("Status of Wind damage to barn roof").selectOption("paid");
  await expect(dialog.locator(".ip-summary")).not.toContainText("open claim");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Renewed" }).click();
  await expect(page.getByText(/Next renewal \d{4}-/)).toBeVisible();
  await dialog.getByRole("button", { name: "Print summary" }).click();
  await expect(page.getByText('Drafted "Insurance policies"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("insurance_policies");
    const r = await T.run({ add: { kind: "auto", carrier: "Road Ins", covers: "2018 Ford F-150" } }, ctx);
    const f = await T.run({ find: { text: "barns" } }, ctx);
    return { added: r.result.added, found: f.result.policies.map(p => p.carrier), bad: (await T.run({ renewed: { id: "IP2" } }, ctx)).error };
  });
  expect(out.added).toBe("IP2");
  expect(out.found).toEqual(["Acme Farm Mutual"]);
  expect(out.bad).toMatch(/renewal date/);
});
