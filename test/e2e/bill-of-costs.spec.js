// Bill of costs (#534): costs from Time and costs, sorted, receipts flagged, deadline from the judgment, drafted
const { test, expect, openApp } = require("./helpers");

test("bill of costs: sorts costs, flags receipts, deadline and draft", async ({ page }, info) => {
  await openApp(page);
  await page.evaluate(() => {
    caseData.caseInfo = { ...(caseData.caseInfo || {}), plaintiff: "Jane Doe", defendant: "Acme LLC" };
    CaseDocs.add(caseData, { name: "Filing receipt.pdf", pages: [{ rawText: "Paid $405" }] }, "exhibit");
    const ex = CaseDocs.exhibits(caseData)[0];
    ex.uid = "u-filing-receipt";
    TimeCosts.add(caseData, { kind: "cost", date: "2026-01-05", category: "Filing fees", amount: "$405", description: "Complaint filing", receipt: ex.uid });
    TimeCosts.add(caseData, { kind: "cost", date: "2026-02-01", category: "Service of process", amount: "$75", description: "Sheriff" });
    TimeCosts.add(caseData, { kind: "cost", date: "2026-03-01", category: "Expert fees", amount: "$1,000", description: "Engineer" });
    renderAll();
    openBillOfCosts();
  });
  const dlg = page.locator("dialog.app-dialog", { has: page.locator(".bc") });
  await expect(dlg.locator(".bc-table tbody tr")).toHaveCount(3);
  await expect(dlg).toContainText("Claiming $480.00");
  await expect(dlg).toContainText("1 without a receipt");
  await expect(dlg.locator(".bc-out input")).toBeDisabled();
  await dlg.locator("[name=judgmentOn]").fill("2026-06-01");
  await dlg.locator("[name=judgmentOn]").dispatchEvent("change");
  await expect(dlg.locator(".bc-deadline")).toContainText("File by 2026-07-01");
  await page.screenshot({ path: info.outputPath("bill-of-costs.png") });
  await dlg.getByRole("button", { name: "Draft the bill of costs" }).click();
  await page.waitForFunction(() => caseData.drafts[0] && caseData.drafts[0].type === "bill-of-costs");
  const html = await page.evaluate(() => caseData.drafts[0].html);
  expect(html).toContain("BILL OF COSTS");
  expect(html).toContain("Receipt to attach");
  expect(html).not.toContain("Engineer");
  const deadline = await page.evaluate(() => DeadlineRules.list(caseData, { now: "2026-06-02" }).find(e => e.id === "bill-of-costs"));
  expect(deadline.due).toBe("2026-07-01");
  const r = await page.evaluate(async () => AgentTools.get("bill_of_costs").run({}, { claimEdit: () => null, fail: e => ({ error: e }) }));
  expect(r.result.totals.claimed).toBe(48000);
});
