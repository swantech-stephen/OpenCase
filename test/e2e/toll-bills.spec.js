// Toll bills (#1008): car, notices with reasons, status, documents, draft, agent tool.
const { test, expect, openApp } = require("./helpers");

test("toll bills: after the sale, transponder paid, status, documents, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openTollBills(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Toll bills and violation fees" });
  const fill = async (label, v) => { await dialog.getByLabel(label, { exact: true }).fill(v); await dialog.getByLabel(label, { exact: true }).blur(); };
  await fill("Plate", "ABC123");
  await fill("Transponder account", "EZ-555");
  await dialog.locator('select[data-tol="goneWhy"]').selectOption("sold");
  await fill("On", "2099-03-01");
  const add = async (n, travel, toll, fees, tag) => {
    await dialog.getByLabel("Agency").fill("E-Toll"); await dialog.getByLabel("Notice number").fill(n);
    await dialog.getByLabel("Travel date").fill(travel); await dialog.getByLabel("Toll", { exact: true }).fill(toll); await dialog.getByLabel("Fees", { exact: true }).fill(fees);
    await dialog.locator("#tolTag").selectOption(tag); await dialog.locator('[data-tol-act="notice"]').click();
  };
  await add("V1", "2099-03-05", "3", "25", "unsure");
  await expect(dialog.locator(".tol-list")).toContainText("travel after the car was sold or traded");
  await add("V2", "2099-02-05", "4", "0", "yes");
  await expect(dialog.locator(".tol-list")).toContainText("the transponder already paid this toll");
  await expect(dialog.locator(".tol-total")).toContainText("$32.00");
  await dialog.locator('select[data-tol-id="N2"][data-tol-field="status"]').selectOption("dismissed");
  await expect(dialog.locator(".tol-total")).toContainText("$28.00");
  await dialog.getByLabel("Toll documents").setInputFiles({ name: "notice.txt", mimeType: "text/plain", buffer: Buffer.from("Violation notice") });
  await expect(dialog.locator(".tol-docs")).toContainText("Documents:");
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData).filter(x => x.tollBills?.plate === "ABC123").length)).toBe(1);
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: dispute" }).click();
  await expect(page.getByText("Drafted \"Toll notice dispute: ABC123\"")).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("toll_bills");
    const r = await T.run({ add_notice: { agency: "E-Toll", number: "V3", travelOn: "2099-04-01", toll: 2, fees: 10, dueOn: "2099-05-01" }, draft: "waive" }, ctx);
    return { afterGone: r.result.analysis.afterGone, drafted: r.result.drafted, bad: (await T.run({ update_notice: { id: "N9" } }, ctx)).error,
      deadlines: DeadlineRules.list(caseData).filter(e => e.kind === "toll-bills").map(e => [e.id, e.due]) };
  });
  expect(out).toEqual({ afterGone: ["N1", "N3"], drafted: "Toll fee waiver request: ABC123", bad: "No notice N9.", deadlines: [["tol-N3", "2099-05-01"]] });
});
