// Life insurance claim (#962): policy, contestability flag, denial and appeal date, documents as exhibits, draft, agent tool.
const { test, expect, openApp } = require("./helpers");

test("life insurance: policy, denial, appeal date, documents, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openLifeInsurance(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Life insurance claim" });
  for (const [l, v] of [["Insurance company", "Acme Life"], ["Policy number", "P-100"], ["Person who died", "Pat Doe"], ["Benefit amount ($)", "100000"]]) {
    await dialog.getByLabel(l, { exact: true }).fill(v);
    await dialog.getByLabel(l, { exact: true }).blur();
  }
  for (const [l, v] of [["Policy issued", "2098-06-01"], ["Date of death", "2099-03-01"]]) { await dialog.getByLabel(l).fill(v); await dialog.getByLabel(l).blur(); }
  await expect(dialog.locator(".lfi-flag")).toContainText("until 2100-06-01");
  await dialog.getByLabel("Coverage through work (ERISA)").check();
  await dialog.getByLabel("Status").selectOption("denied");
  await dialog.getByLabel("Reason given").selectOption("contestable");
  await dialog.getByLabel("Decision letter dated").fill("2099-04-01");
  await dialog.getByLabel("Decision letter dated").blur();
  await expect(dialog.locator(".lfi-info")).toContainText("Appeal by 2099-05-31");
  await dialog.getByLabel("Life insurance documents").setInputFiles({ name: "denial-letter.txt", mimeType: "text/plain", buffer: Buffer.from("We deny the claim") });
  await expect(dialog.locator(".lfi-docs")).toContainText("Documents:");
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData).filter(x => x.lifeInsurance?.policyNo === "P-100").length)).toBe(1);
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: appeal" }).click();
  await expect(page.getByText('Drafted "Appeal of life insurance denial: Pat Doe"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("life_insurance");
    const r = await T.run({ set: { appealBy: "2099-09-27" }, draft: "file" }, ctx);
    return { due: r.result.analysis.appealDue, drafted: r.result.drafted, bad: (await T.run({ set: { status: "lost" } }, ctx)).error, deadlines: DeadlineRules.list(caseData).filter(e => e.kind === "life-insurance").map(e => e.id) };
  });
  expect(out).toEqual({ due: "2099-09-27", drafted: "Request for claim file and policy: Pat Doe", bad: "status is one of pending, paid, denied, delayed, interpleader.", deadlines: ["lfi-appeal"] });
});
