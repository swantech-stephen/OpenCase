// Counterclaims (#578): possible claims from a defendant's facts, the compulsory-counterclaim note, adding one as a
// Count with its elements on the proof chart, drafting the section, the AI path and the agent tools.
const { test, expect, openApp, sse } = require("./helpers");

test("a defendant sees possible counterclaims, adds one as a Count, and drafts the section", async ({ page }) => {
  await page.route(/localhost:1234/, route => {
    if (route.request().url().endsWith("/models")) return route.fulfill({ status: 200, contentType: "application/json", body: '{"data":[{"id":"google/gemma-4-e4b"}]}' });
    return route.fulfill({ status: 200, contentType: "text/event-stream", body: sse.chunks([{ content: JSON.stringify({ claims: [
      { title: "Conversion", against: "Plaintiff", elements: [], facts: [3], why: "Plaintiff may have kept Defendant's tools." }] }) }]) });
  });
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    caseData.partyRole = "DEFENDANT";
    caseData.caseInfo.jurisdiction = "GA";
    caseData.counts = [{ id: "c1", title: "Unpaid Rent", description: "Rent unpaid.", answer: "", servedBy: "PLAINTIFF" }];
    caseData.timeline = [
      { date: "2025-01-02", event: "Plaintiff signed a lease agreement with Defendant for 12 months.", servedBy: "DEFENDANT" },
      { date: "2025-02-10", event: "Defendant paid a $1,500 deposit.", servedBy: "DEFENDANT" },
      { date: "2025-03-01", event: "Plaintiff took Defendant's tools from the shed.", servedBy: "DEFENDANT" }
    ];
    saveCaseState(); renderAll();
    openCounterclaims();
  });
  const dlg = page.locator("dialog[open] .cc");
  await expect(dlg.locator(".cc-rule")).toContainText("O.C.G.A. § 9-11-13(a)");
  await expect(dlg.locator(".cc-rule")).toContainText("due 30 days after service");
  await expect(dlg.locator(".cc-list > li").first()).toContainText("Breach of Contract");
  await dlg.getByRole("button", { name: "Suggest from my facts with AI" }).click();
  await expect(dlg.locator('.cc-list > li[data-src="ai"]')).toContainText("Plaintiff may have kept Defendant's tools.");
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });

  await dlg.locator(".cc-list > li", { hasText: "Breach of Contract" }).getByRole("button", { name: "Add as counterclaim" }).click();
  await expect(dlg.locator(".cc-mine li")).toHaveText(["Counterclaim: Breach of Contract"]);
  const row = await page.evaluate(() => CaseBoard.proofChart(caseData).find(c => c.title === "Counterclaim: Breach of Contract"));
  expect(row.elements.length).toBe(4);
  await dlg.getByRole("button", { name: "Draft the counterclaim section" }).click();
  const draft = await page.evaluate(() => caseData.drafts[0]);
  expect(draft.title).toBe("Counterclaim");
  expect(draft.html || JSON.stringify(draft)).toContain("COUNTERCLAIM 1: BREACH OF CONTRACT");
  await page.keyboard.press("Escape");

  const listed = await page.evaluate(() => AgentTools.get("suggest_counterclaims").run({ use_ai: false }, { claimEdit: () => null, fail: e => ({ error: e }), inPool: false }));
  expect(listed.result.timing.rule).toBe("O.C.G.A. § 9-11-13(a)");
  expect(listed.result.ours).toEqual(["Counterclaim: Breach of Contract"]);
  const added = await page.evaluate(() => AgentTools.get("add_counterclaim").run({ title: "Conversion", facts: [3] }, { claimEdit: () => null, fail: e => ({ error: e }), inPool: false }));
  expect(added.result.count).toBe("Counterclaim: Conversion");
});
