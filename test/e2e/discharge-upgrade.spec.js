// Military discharge upgrade (#1037): service, board choice, conditions, records, applications, documents, draft, agent tool.
const { test, expect, openApp } = require("./helpers");

test("discharge upgrade: board, liberal consideration, denial, documents, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openDischargeUpgrade(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Military discharge upgrade" });
  const sep = await page.evaluate(() => { const d = new Date(); d.setUTCFullYear(d.getUTCFullYear() - 14); d.setUTCMonth(d.getUTCMonth() + 3); return d.toISOString().slice(0, 10); });
  await dialog.locator('[data-dsu-field="branch"]').selectOption("marines");
  await dialog.locator('[data-dsu-field="characterization"]').selectOption("oth");
  await dialog.locator('[data-dsu-field="separatedOn"]').fill(sep);
  await dialog.locator('[data-dsu-field="separatedOn"]').press("Tab");
  await expect(dialog.locator(".dsu-total")).toContainText("Naval Discharge Review Board (DD Form 293)");
  await expect(dialog.locator(".dsu-total")).toContainText("within a year");
  await dialog.locator('[data-dsu-group="conditions"][data-dsu-key="ptsd"]').check();
  await expect(dialog.locator(".dsu-total")).toContainText("liberal consideration");
  await dialog.locator('[data-dsu-group="records"][data-dsu-key="dd214"]').check();
  await expect(dialog.locator(".dsu-warn")).not.toContainText("DD-214 (all copies)");
  await dialog.locator("#dsuFiled").fill("2026-01-05");
  await dialog.locator(".dsu-add").getByRole("button", { name: "Add" }).click();
  await dialog.locator('[data-dsu-app="A1"]').selectOption("denied");
  await expect(dialog.locator(".dsu-total")).toContainText("Board for Correction of Naval Records (DD Form 149)");
  await dialog.getByLabel("Discharge upgrade documents").setInputFiles({ name: "dd214.txt", mimeType: "text/plain", buffer: Buffer.from("dd214") });
  await expect(dialog.locator(".dsu-docs")).toContainText("Documents:");
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData).filter(x => x.dischargeUpgrade).length)).toBe(1);
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: personal statement outline" }).click();
  await expect(page.getByText("Drafted \"Personal statement for discharge upgrade\"")).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("discharge_upgrade");
    const r = await T.run({ remove_application: "A1", draft: "application" }, ctx);
    return { board: r.result.analysis.board, drafted: r.result.drafted, bad: (await T.run({ set: { branch: "militia" } }, ctx)).error,
      deadlines: DeadlineRules.list(caseData).filter(e => e.kind === "discharge-upgrade").map(e => e.id) };
  });
  expect(out).toEqual({ board: "drb", drafted: "Discharge upgrade application", bad: expect.stringMatching(/branch is one of/), deadlines: ["dsu-drb"] });
});
