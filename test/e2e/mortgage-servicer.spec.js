// Mortgage servicer errors (#978): loan, errors, a notice of error with its deadlines, documents, draft, agent tool.
const { test, expect, openApp } = require("./helpers");

test("mortgage servicer: errors, notice of error, deadlines, documents, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openMortgageServicer(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Mortgage servicer errors" });
  for (const [l, v] of [["Servicer", "Acme Servicing"], ["Loan number", "555"]]) { await dialog.getByLabel(l, { exact: true }).fill(v); await dialog.getByLabel(l, { exact: true }).blur(); }
  await dialog.getByLabel("Kind of error").selectOption("payment");
  await dialog.getByLabel("Error date").fill("2099-03-01");
  await dialog.getByLabel("What went wrong").fill("March payment not credited");
  await dialog.getByLabel("Amount ($)").fill("1450");
  await dialog.getByRole("button", { name: "Add error" }).click();
  await expect(dialog.locator(".msv-list").first()).toContainText("E1 · Payment not credited");
  await expect(dialog.locator(".msv-warn")).toContainText("Not in a sent notice yet: E1");
  await dialog.getByRole("button", { name: /New notice of error/ }).click();
  const letter = dialog.locator(".msv-letter");
  await expect(letter).toContainText("Errors: E1");
  await letter.getByLabel("They got it").fill("2099-03-06");
  await letter.getByLabel("They got it").blur();
  await expect(letter.locator(".msv-due")).toContainText("Add the date sent");
  await letter.getByLabel("Sent", { exact: true }).fill("2099-03-02");
  await letter.getByLabel("Sent", { exact: true }).blur();
  await expect(letter.locator(".msv-due")).toContainText("Acknowledge by 2099-03-13");
  await dialog.getByLabel("Mortgage servicer documents").setInputFiles({ name: "bank.txt", mimeType: "text/plain", buffer: Buffer.from("Paid 3/1") });
  await expect(dialog.locator(".msv-docs")).toContainText("Documents:");
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData).filter(x => x.mortgageServicer?.loan === "555").length)).toBe(1);
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await letter.getByRole("button", { name: "Draft", exact: true }).click();
  await expect(page.getByText('Drafted "Notice of error L1: Acme Servicing"')).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("mortgage_servicer");
    const r = await T.run({ add_letter: { type: "rfi", ownerOnly: true, sentOn: "2099-04-01", method: "online" }, draft: "L2" }, ctx);
    return { drafted: r.result.drafted, bad: (await T.run({ add_error: { what: "x", kind: "wizard" } }, ctx)).error,
      deadlines: DeadlineRules.list(caseData).filter(e => e.kind === "mortgage-servicer").map(e => e.id).sort() };
  });
  expect(out.drafted).toBe("Request for information L2: Acme Servicing");
  expect(out.bad).toMatch(/^kind is one of payment/);
  expect(out.deadlines).toEqual(["msv-ack-L1", "msv-ack-L2", "msv-answer-L1", "msv-answer-L2"]);
});
