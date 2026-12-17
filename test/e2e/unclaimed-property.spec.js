// Unclaimed property (#936): states to search, a claim with its status, a draft, the agent tool.
const { test, expect, openApp } = require("./helpers");

test("unclaimed property: search, claim, status, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openUnclaimedProperty(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Unclaimed property" });
  await dialog.getByLabel("Name to search").fill("Pat Doe");
  await dialog.getByLabel("State to search").fill("ga");
  await dialog.getByRole("button", { name: "Add state" }).click();
  await expect(dialog.locator(".ucl-list li")).toHaveCount(1);
  await expect(dialog.locator(".ucl-warn")).toContainText("Not searched yet: GA");
  await dialog.locator(".ucl-list input[type=date]").fill("2026-01-02");
  await expect(dialog.locator(".ucl-info")).toContainText("1 of 1 state searched");
  await expect(dialog.locator(".ucl-warn")).not.toContainText("Not searched yet");
  await dialog.getByLabel("Claim state").fill("GA");
  await dialog.getByLabel("Claim reported by").fill("Old Bank");
  await dialog.getByLabel("Claim amount").fill("312.40");
  await dialog.getByRole("button", { name: "Add claim" }).click();
  await expect(dialog.locator(".ucl-claim")).toHaveCount(1);
  await expect(dialog.locator(".ucl-status")).toHaveText("Not filed");
  await expect(dialog.locator(".ucl-info")).toContainText("$312.40");
  await dialog.locator(".ucl-claim").getByLabel("Filed").fill("2020-01-05");
  await expect(dialog.locator(".ucl-status")).toHaveText("No word in 90 days");
  await expect(dialog.getByLabel("Name to search")).toHaveValue("Pat Doe");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: claim cover letter" }).click();
  await expect(page.getByText('Drafted "Unclaimed property claim: GA, Old Bank"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) };
    const r = await AgentTools.get("unclaimed_property").run({ states: [{ state: "fl", searchedOn: "2026-01-03" }], add_claims: [{ state: "FL", holder: "Insurer", amount: 50 }], federal: { treasury: "2026-01-03" } }, ctx);
    return { states: r.result.record.searches.map(s => s.state), claims: r.result.claims.length, fed: r.result.record.federal.treasury, bad: (await AgentTools.get("unclaimed_property").run({ states: [{ state: "Florida" }] }, ctx)).error };
  });
  expect(out).toEqual({ states: ["FL", "GA"], claims: 2, fed: "2026-01-03", bad: "state is a two-letter code, like GA." });
});
