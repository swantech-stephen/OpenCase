// Important papers (#1090): add papers, mask numbers, where kept, scan, printout, agent tool.
const { test, expect, openApp } = require("./helpers");

test("important papers: add, mask, where kept, scan, printout, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openImportantPapers(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Important papers" });
  await expect(dialog.locator(".ip-warn")).toContainText("hardest to replace");
  await dialog.getByLabel("Kind of paper").selectOption("passport");
  await dialog.getByLabel("Whose").fill("Sam");
  await dialog.getByLabel("Where the original is").fill("Fire safe");
  await dialog.getByLabel("Last four of the number").fill("C01234567");
  await dialog.getByLabel("Expires").fill("2099-06-01");
  await dialog.getByRole("button", { name: "Add paper" }).click();
  await expect(dialog.locator(".ip-list")).toContainText("Passport · Sam · ending 4567 · expires 2099-06-01");
  expect(await page.evaluate(() => JSON.stringify(caseData.importantPapers))).not.toContain("C0123");
  await dialog.getByLabel("Kind of paper").selectOption("deed");
  await dialog.getByLabel("Whose").fill("Sam and Alex");
  await dialog.getByRole("button", { name: "Add paper" }).click();
  await expect(dialog.locator(".ip-warn")).toContainText("1 paper doesn't say where");
  await dialog.getByLabel("Where P2 is kept").fill("Bank box");
  await dialog.getByLabel("Where P2 is kept").blur();
  await expect(dialog.locator(".ip-warn")).not.toContainText("doesn't say where");
  await dialog.getByLabel("Scan of P1").setInputFiles({ name: "passport.txt", mimeType: "text/plain", buffer: Buffer.from("scan") });
  await expect(dialog.locator(".ip-scan")).toHaveCount(1);
  await expect(dialog.locator(".ip-total")).toContainText("1 scanned");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: where my papers are" }).click();
  await expect(page.getByText('Drafted "Where my important papers are"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("important_papers");
    const r = await T.run({ add: [{ kind: "will", whose: "Sam", where: "Lawyer's office", tellWho: "Alex" }] }, ctx);
    return { n: r.result.papers.length, missing: r.result.missingCore, bad: (await T.run({ add: [{ kind: "ufo" }] }, ctx)).error, ids: DeadlineRules.list(caseData).filter(e => e.kind === "important-papers").map(e => e.id) };
  });
  expect(out).toEqual({ n: 3, missing: ["poa", "health"], bad: "kind is one of birth, passport, id, ssn, deed, title, will, poa, health, insurance, accounts, tax, marriage, military, medical, other.", ids: ["papers-P1"] });
});
