// Roommate dispute (#1010): roommate, costs, payment, balances, documents, draft, agent tool.
const { test, expect, openApp } = require("./helpers");

test("roommate dispute: shares, costs, payment, balance, documents, demand, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openRoommateDispute(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Roommate or co-tenant dispute" });
  const fill = async (label, v) => { await dialog.getByLabel(label, { exact: true }).fill(v); await dialog.getByLabel(label, { exact: true }).blur(); };
  await fill("Your name", "Pat");
  await fill("Address", "12 Elm");
  await dialog.getByLabel("Roommate's name").fill("Sam");
  await dialog.getByLabel("Share percent").fill("50");
  await dialog.locator('[data-rmd-act="person"]').click();
  await expect(dialog.locator(".rmd-me")).toContainText("Pat: 50%");
  for (const m of ["2099-10", "2099-11"]) {
    await dialog.getByLabel("Month", { exact: true }).fill(m);
    await dialog.getByLabel("Amount", { exact: true }).fill("2000");
    await dialog.locator('[data-rmd-act="cost"]').click();
  }
  await dialog.getByLabel("Kind of cost").selectOption("damage");
  await dialog.getByLabel("Amount", { exact: true }).fill("300");
  await dialog.getByLabel("Who owes it").selectOption("P1");
  await dialog.locator('[data-rmd-act="cost"]').click();
  await expect(dialog.locator(".rmd-bal")).toContainText("Sam (50%): share of costs $2,300.00, owes $2,300.00");
  await dialog.getByLabel("Payment amount").fill("500");
  await dialog.getByLabel("How paid").fill("Venmo");
  await dialog.locator('[data-rmd-act="payment"]').click();
  await expect(dialog.locator(".rmd-bal")).toContainText("owes $1,800.00");
  await dialog.getByLabel("Roommate documents").setInputFiles({ name: "venmo.txt", mimeType: "text/plain", buffer: Buffer.from("Venmo history") });
  await expect(dialog.locator(".rmd-docs")).toContainText("Documents:");
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData).filter(x => x.roommateDispute?.address === "12 Elm").length)).toBe(1);
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: demand to Sam" }).click();
  await expect(page.getByText("Drafted \"Demand to roommate: Sam\"")).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("roommate_dispute");
    const r = await T.run({ set: { demandOn: "2099-12-01" }, add_cost: { month: "2099-12", kind: "utility", amount: 100, paidBy: "P1" }, draft: "agreement" }, ctx);
    return { owing: r.result.analysis.owing, drafted: r.result.drafted, bad: (await T.run({ add_payment: { from: "me", to: "P5", amount: 1 } }, ctx)).error,
      deadlines: DeadlineRules.list(caseData).filter(e => e.kind === "roommate-dispute").map(e => [e.id, e.due]) };
  });
  expect(out).toEqual({ owing: [{ id: "P1", amount: 175000 }], drafted: "Roommate agreement: 12 Elm", bad: "from and to are two different people: me or a roommate id like P1.", deadlines: [["rmd-demand", "2099-12-15"]] });
});
