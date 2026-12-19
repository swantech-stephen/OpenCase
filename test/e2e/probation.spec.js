// On probation (#1062): term, conditions with progress, check-ins, violation, documents, draft, agent tool.
const { test, expect, openApp } = require("./helpers");

test("probation: term, conditions, check-ins, violation, documents, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openProbation(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "On probation" });
  await dialog.getByLabel("Case number").fill("CR-99-1"); await dialog.getByLabel("Case number").blur();
  await dialog.getByLabel("Sentenced on").fill("2099-01-31");
  for (const [l, v] of [["Term (months)", "24"], ["Possible after (months)", "12"], ["Probation officer", "Officer Diaz"]]) { await dialog.getByLabel(l, { exact: true }).fill(v); await dialog.getByLabel(l, { exact: true }).blur(); }
  await expect(dialog.locator(".prob-total")).toContainText("2101-01-31");
  await expect(dialog.locator(".prob-total")).toContainText("2100-01-31");
  await dialog.getByLabel("Condition kind").selectOption("service");
  await dialog.getByLabel("Condition", { exact: true }).fill("Community service");
  await dialog.getByLabel("How many").fill("100");
  await dialog.getByRole("button", { name: "Add condition" }).click();
  await dialog.getByLabel("Add to Community service").fill("25");
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(dialog.locator(".prob-list").first()).toContainText("25 hours of 100 hours");
  await dialog.getByLabel("Check-in date").fill("2099-03-01");
  await dialog.getByRole("button", { name: "Add check-in" }).click();
  await dialog.getByLabel("Done").check();
  await dialog.getByLabel("Notice date").fill("2099-04-01");
  await dialog.getByLabel("What the notice says").fill("Missed a class");
  await dialog.getByLabel("Hearing date").fill("2099-04-20");
  await dialog.getByRole("button", { name: "Add notice" }).click();
  await expect(dialog.locator(".prob-warn")).toContainText("public defender");
  await dialog.getByLabel("Probation documents").setInputFiles({ name: "signin.txt", mimeType: "text/plain", buffer: Buffer.from("Sign-in sheet") });
  await expect(dialog.locator(".prob-docs")).toContainText("Documents:");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: early termination outline" }).click();
  await expect(page.getByText('Drafted "Outline: motion for early termination of probation"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("probation");
    const r = await T.run({ add_condition: { kind: "money", what: "Restitution", needed: 500 }, progress: { id: "K1", add: 75 }, draft: "summary" }, ctx);
    return { owed: r.result.analysis.owed, svc: r.result.analysis.conditions[0].met, drafted: r.result.drafted, bad: (await T.run({ add_condition: { kind: "chores" } }, ctx)).error,
      ids: DeadlineRules.list(caseData).filter(e => e.kind === "probation").map(e => e.id).sort() };
  });
  expect(out).toEqual({ owed: 50000, svc: true, drafted: "Probation compliance summary: CR-99-1", bad: "kind is one of service, classes, money, testing, no-contact, travel, other.", ids: ["prob-early", "prob-ends", "prob-hearing-X1"] });
});
