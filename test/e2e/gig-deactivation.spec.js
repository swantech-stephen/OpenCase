// Deactivated by a gig app (#980): account, reason, facts, money, documents, draft, agent tool.
const { test, expect, openApp } = require("./helpers");

test("gig deactivation: account, reason, facts, appeal date, documents, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openGigDeactivation(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Deactivated by a gig app" });
  await dialog.getByLabel("Platform", { exact: true }).fill("RideCo");
  await dialog.getByLabel("Platform", { exact: true }).blur();
  await dialog.getByLabel("Deactivated on").fill("2099-03-01");
  await dialog.getByLabel("Deactivated on").blur();
  await expect(dialog.locator(".gig-total")).toContainText("Appeal by 2099-03-31");
  await dialog.locator('select[data-gig="reasonKind"]').selectOption("background");
  await expect(dialog.locator(".gig-warn")).toContainText("copy of the report");
  await dialog.getByLabel("Fact date").fill("2099-02-28");
  await dialog.getByLabel("Fact", { exact: true }).fill("Clean driving record since 2010");
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(dialog.locator(".gig-list")).toContainText("2099-02-28 · Clean driving record");
  await dialog.getByLabel("Earnings held ($)").fill("640");
  await dialog.getByLabel("Earnings held ($)").blur();
  await expect(dialog.getByRole("button", { name: "Draft: demand held earnings" })).toBeVisible();
  await dialog.getByLabel("Gig deactivation documents").setInputFiles({ name: "notice.txt", mimeType: "text/plain", buffer: Buffer.from("Your account is deactivated") });
  await expect(dialog.locator(".gig-docs")).toContainText("Documents:");
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData).filter(x => x.gigDeactivation?.platform === "RideCo").length)).toBe(1);
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: appeal" }).click();
  await expect(page.getByText('Drafted "Deactivation appeal: RideCo"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("gig_deactivation");
    const r = await T.run({ set: { dataAskedOn: "2099-03-02" }, add_evidence: { what: "Rider apologized" }, draft: "data" }, ctx);
    return { facts: r.result.record.evidence.length, drafted: r.result.drafted, bad: (await T.run({ set: { work: "pirate" } }, ctx)).error, deadlines: DeadlineRules.list(caseData).filter(e => e.kind === "gig-deactivation").map(e => [e.id, e.due]).sort() };
  });
  expect(out).toEqual({ facts: 2, drafted: "Data request: RideCo", bad: "work is one of rideshare, delivery, freelance, other.", deadlines: [["gig-appeal", "2099-03-31"], ["gig-data", "2099-04-16"]] });
});
