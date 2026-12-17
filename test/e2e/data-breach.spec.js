// Data breach notice (#938): a breach, the steps for its data, the harm log, a draft, the agent tool.
const { test, expect, openApp } = require("./helpers");

test("data breach: breach, steps by data, harm log, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openDataBreach(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Data breach notice" });
  await dialog.getByLabel("Breached company").fill("MegaRetail");
  await dialog.getByRole("button", { name: "Add breach" }).click();
  await expect(dialog.locator(".dbn-card")).toHaveCount(1);
  await expect(dialog.locator(".dbn-steps")).toHaveCount(0);
  await dialog.getByLabel("Social Security number").check();
  await expect(dialog.locator(".dbn-steps li")).not.toHaveCount(0);
  await expect(dialog.locator(".dbn-steps")).toContainText("IRS Identity Protection PIN");
  await dialog.getByLabel(/^Done on: Freeze your credit/).fill("2026-03-02");
  await expect(dialog.locator(".dbn-info")).toContainText(/Steps done 1 of \d+/);
  await dialog.locator(".dbn-card").getByLabel("Settlement claim by").fill("2099-01-15");
  await dialog.getByLabel("What happened").fill("Fraud charge");
  await dialog.getByLabel("Cost").fill("120");
  await dialog.getByLabel("Hours spent").fill("2");
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(dialog.locator(".dbn-list li")).toHaveCount(1);
  await expect(dialog.locator(".dbn-info")).toContainText("Losses $120.00 · Time 2 h");
  await expect(dialog.locator(".dbn-warn")).toContainText("Class action settlements");
  await expect(dialog.getByLabel("Social Security number")).toBeChecked();
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: losses and time" }).click();
  await expect(page.getByText('Drafted "Data breach losses and time: MegaRetail"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) };
    const r = await AgentTools.get("data_breach").run({ add_breaches: [{ company: "Clinic", data: ["health"] }], steps: { eob: "2026-04-01" }, draft: "request" }, ctx);
    return { breaches: r.result.record.breaches.length, eob: r.result.steps.find(s => s.key === "eob").doneOn, drafted: r.result.drafted, dl: DeadlineRules.list(caseData, { now: "2098-12-01" }).some(e => e.kind === "data-breach"), bad: (await AgentTools.get("data_breach").run({ steps: { teleport: "2026-01-01" } }, ctx)).error.startsWith("step is one of") };
  });
  expect(out).toEqual({ breaches: 2, eob: "2026-04-01", drafted: "Data breach information request: MegaRetail", dl: true, bad: true });
});
