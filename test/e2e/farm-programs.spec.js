// Farm programs (#1087): office, program, practice, checklist, payment, warnings, draft, agent tool.
const { test, expect, openApp } = require("./helpers");

test("farm programs: program, practices, checklist, payments, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); FarmLogs.addField(caseData, { name: "North 80", acres: 80 }); saveCaseState(); renderAll(); openFarmPrograms(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Farm programs" });
  await dialog.getByLabel("Program name").fill("EQIP contract");
  await dialog.locator("#fpKind").selectOption("contract");
  await dialog.getByRole("button", { name: "Add program" }).click();
  await expect(dialog.locator(".fp-warn")).toContainText("Add your county office");
  await dialog.getByLabel("County office", { exact: true }).fill("Green County FSA");
  await dialog.getByLabel("County office", { exact: true }).blur();
  await expect(dialog.locator(".fp-warn")).not.toContainText("Add your county office");
  await dialog.getByLabel("North 80").check();
  await expect(dialog.locator(".fp-check")).toContainText("missing: North 80");
  await dialog.getByLabel("Practice", { exact: true }).fill("Fencing");
  await dialog.getByLabel("Practice due").fill("2000-02-01");
  await dialog.getByLabel("Practice payment").fill("2000");
  await dialog.getByRole("button", { name: "Add practice" }).click();
  await expect(dialog.locator(".fp-warn")).toContainText('"Fencing" was due 2000-02-01');
  await dialog.getByLabel("Fencing done on").fill("2000-01-30");
  await expect(dialog.locator(".fp-warn")).toContainText("$2,000.00 is expected for finished practices and $0.00 has been received");
  await dialog.getByLabel("Payment amount").fill("2000");
  await dialog.getByRole("button", { name: "Add payment" }).click();
  await expect(dialog.locator("h4", { hasText: "Payments received" })).toContainText("$2,000.00 of $2,000.00 expected");
  await expect(dialog.locator(".fp-warn")).not.toContainText("has been received");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: cover letter" }).click();
  await expect(page.getByText('Drafted "Cover letter: EQIP contract"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("farm_programs");
    const r = await T.run({ add_program: { name: "Acreage report", agency: "fsa", kind: "report", dueOn: "2099-07-15" } }, ctx);
    return { added: r.result.added, bad: (await T.run({ add_program: { name: "X", status: "maybe" } }, ctx)).error, ids: DeadlineRules.list(caseData).filter(e => e.kind === "farm-programs").map(e => e.id) };
  });
  expect(out.added).toBe("G2");
  expect(out.bad).toMatch(/^status is one of planning/);
  expect(out.ids).toEqual(["fp-due-G2"]);
});
