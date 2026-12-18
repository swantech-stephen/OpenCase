// Noncompete or nonsolicit agreement (#990): agreement, state, clauses, letter, documents, draft, agent tool.
const { test, expect, openApp } = require("./helpers");

test("noncompete: agreement, state ban, clause, letter, documents, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openNoncompete(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Noncompete or nonsolicit agreement" });
  await dialog.getByLabel("Former employer").fill("Acme");
  await dialog.getByLabel("Former employer").blur();
  await dialog.getByLabel("State where you work").fill("Minnesota");
  await dialog.getByLabel("State where you work").blur();
  await expect(dialog.locator(".ncp-warn")).toContainText("Minnesota law bars most employee noncompetes");
  await dialog.getByLabel("Length (months)").fill("12");
  await dialog.getByLabel("Length (months)").blur();
  await dialog.getByLabel("Job ended").fill("2099-01-31");
  await dialog.getByLabel("Job ended").blur();
  await expect(dialog.locator(".ncp-total")).toContainText("runs until 2100-01-31");
  await dialog.getByLabel("Section", { exact: true }).fill("7(b)");
  await dialog.getByLabel("Clause text").fill("Employee shall not work for a competitor.");
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(dialog.locator(".ncp-list")).toContainText("7(b): “Employee shall not work for a competitor.”");
  await dialog.getByLabel("Letter received").fill("2099-02-10");
  await dialog.getByLabel("Letter received").blur();
  await expect(dialog.getByRole("button", { name: "Draft: reply to their letter" })).toBeVisible();
  await dialog.getByLabel("Noncompete documents").setInputFiles({ name: "agreement.txt", mimeType: "text/plain", buffer: Buffer.from("Noncompetition agreement") });
  await expect(dialog.locator(".ncp-docs")).toContainText("Documents:");
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData).filter(x => x.noncompete?.employer === "Acme").length)).toBe(1);
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: reply to their letter" }).click();
  await expect(page.getByText("Drafted \"Reply to Acme's letter\"")).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("noncompete");
    const r = await T.run({ set: { replyBy: "2099-02-20", kind: "both" }, add_clause: { text: "No solicitation of customers." }, draft: "questions" }, ctx);
    return { clauses: r.result.record.clauses.length, drafted: r.result.drafted, bad: (await T.run({ set: { kind: "all" } }, ctx)).error, deadlines: DeadlineRules.list(caseData).filter(e => e.kind === "noncompete").map(e => [e.id, e.due]).sort() };
  });
  expect(out).toEqual({ clauses: 2, drafted: "Noncompete: questions for a lawyer", bad: "kind is one of noncompete, nonsolicit, both, nda.", deadlines: [["ncp-ends", "2100-01-31"], ["ncp-reply", "2099-02-20"]] });
});
