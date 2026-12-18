// Buy now, pay later dispute (#1012): plans with flags, documents, draft, agent tool.
const { test, expect, openApp } = require("./helpers");

test("buy now, pay later: installments after the problem flagged, documents, draft, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); normalizeCaseData(); saveCaseState(); renderAll(); openBnplDispute(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Buy now, pay later dispute" });
  await dialog.getByLabel("Installments paid with").selectOption("credit");
  await dialog.getByLabel("Lender", { exact: true }).fill("Klarna");
  await dialog.getByLabel("Merchant", { exact: true }).fill("Shoe Co");
  await dialog.getByLabel("Order number").fill("77");
  await dialog.getByLabel("Purchase amount").fill("120");
  await dialog.getByLabel("First payment").fill("2026-01-01");
  await dialog.locator('[data-bnp-act="plan"]').click();
  await expect(dialog.locator(".bnp-list")).toContainText("Klarna for Shoe Co #77");
  const field = (f) => dialog.locator(`[data-bnp-id="L1"][data-bnp-field="${f}"]`);
  await field("problem").selectOption("returned");
  await field("problemOn").fill("2026-01-10"); await field("problemOn").blur();
  await field("paid").fill("60"); await field("paid").blur();
  await expect(dialog.locator(".bnp-list")).toContainText("3 due after the problem");
  await expect(dialog.locator(".bnp-total")).toContainText("$60.00");
  await expect(dialog.locator(".bnp-warn")).toContainText("open a dispute with the lender");
  await dialog.getByLabel("Pay-later documents").setInputFiles({ name: "return-receipt.txt", mimeType: "text/plain", buffer: Buffer.from("Returned") });
  await expect(dialog.locator(".bnp-docs")).toContainText("Documents:");
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData).filter(x => x.bnplDispute?.lender === "Klarna").length)).toBe(1);
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Draft: dispute to lender" }).click();
  await expect(page.getByText("Drafted \"Pay-later dispute: Klarna\"")).toBeVisible();
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("bnpl_dispute");
    const r = await T.run({ add_plan: { lender: "Affirm", merchant: "TV Mart", amount: 400, firstOn: "2099-01-01", problem: "notArrived", problemOn: "2099-01-03", lenderOn: "2099-01-04" }, draft: "cfpb", plan: "L2" }, ctx);
    return { id: r.result.record.plans[1].id, drafted: r.result.drafted, bad: (await T.run({ update_plan: { id: "L2", problem: "meh" } }, ctx)).error,
      deadlines: DeadlineRules.list(caseData).filter(e => e.kind === "bnpl-dispute").map(e => e.id).sort() };
  });
  expect(out).toEqual({ id: "L2", drafted: "CFPB complaint: Affirm", bad: expect.stringMatching(/problem is one of/), deadlines: ["bnp-L2-next", "bnp-L2-reply"] });
});
