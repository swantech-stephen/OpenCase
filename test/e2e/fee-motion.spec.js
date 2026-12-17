// Fees and expenses after judgment (#661): Georgia's 45 days from the final ruling, picking the conduct and the
// expenses, drafting the three papers, and the agent's draft_fee_motion tool.
const { test, expect, openApp } = require("./helpers");

test("fee motion: deadline, facts, expenses and the papers", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await page.waitForFunction(() => caseData.timeline.length > 0);
  await page.evaluate(() => {
    caseData.caseInfo.jurisdiction = "GA";
    caseData.timeline.push({ date: "2026-05-01", event: "Defendant refused to produce the photos despite the court's order." });
    TimeCosts.add(caseData, { kind: "cost", date: "2026-01-02", amount: "$214", category: "Filing fees", description: "Filing fee" });
    TimeCosts.add(caseData, { kind: "cost", date: "2026-02-02", amount: "$50", category: "Service of process", description: "Sheriff service" });
  });

  page.evaluate(() => { openFeeMotion(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Fees and expenses after judgment" });
  await dialog.locator('[data-fm="finalOn"]').fill("2026-06-01");
  await dialog.locator('[data-fm="finalOn"]').dispatchEvent("change");
  await expect(dialog.locator(".fm-grounds")).toContainText("due Jul 16, 2026");
  await expect(dialog.locator(".fm-total")).toContainText("$264.00");
  await dialog.locator(".fm-facts label", { hasText: "refused to produce the photos" }).locator("input").check();
  await dialog.locator(".fm-lines label", { hasText: "Sheriff service" }).locator("input").uncheck();
  await expect(dialog.locator(".fm-total")).toContainText("$214.00");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });

  await dialog.getByRole("button", { name: "Draft motion, declaration and order" }).click();
  await page.waitForFunction(() => (caseData.drafts || []).some(d => d.title === "Proposed order (fees and expenses)"));
  const motion = await page.evaluate(() => caseData.drafts.find(d => d.title === "Motion for fees and expenses").html);
  expect(motion).toContain("9-15-14");
  expect(motion).toContain("refused to produce the photos");
  expect(motion).toContain("$214.00");
  await page.evaluate(() => document.querySelector("#pleadingModal")?.close());
  expect(await page.evaluate(() => DeadlineRules.list(caseData, { now: new Date("2026-06-02T12:00:00Z") }).some(d => d.id === "fees-9-15-14"))).toBe(true);

  const out = await page.evaluate(async () => AgentTools.call("draft_fee_motion", { filedOn: "2026-06-20" }, { run: { mode: "agent" }, claimEdit: () => null, fail: e => ({ error: e }) }));
  expect(out.result.totals.total).toBe("$214.00");
  expect(out.result.deadlines[0].due).toBe("2026-07-16");
});
