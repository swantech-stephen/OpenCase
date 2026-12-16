// Proposed findings of fact and conclusions of law (#553): built from the proof chart, gaps listed, the
// draft made from the window and by the agent tools.
const { test, expect, openApp } = require("./helpers");

test("findings and conclusions from the proof chart, the draft, and the agent tools", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    caseData.caseInfo.plaintiff = "Pat Lee";
    caseData.caseInfo.defendant = "Acme Roofing";
    caseData.timeline = [
      { date: "2025-05-01", event: "Acme installed the roof.", status: "Admitted" },
      { date: "2025-06-10", event: "The roof leaked into the kitchen.", status: "" }
    ];
    caseData.counts = [{ id: "c1", title: "Breach of contract", description: "", answer: "" }];
    const B = CaseBoard;
    const a = B.addElement(caseData, "c1", "A contract existed");
    const b = B.addElement(caseData, "c1", "Acme breached it");
    B.addElement(caseData, "c1", "Damages");
    const f0 = B.addCard(caseData, "event", B.uidOf(caseData.timeline[0], "ev"));
    const f1 = B.addCard(caseData, "event", B.uidOf(caseData.timeline[1], "ev"));
    B.connect(caseData, f0.id, a.card.id, "proves");
    B.connect(caseData, f1.id, b.card.id, "proves");
    saveCaseState(); renderAll();
    openFindings();
  });
  const dlg = page.locator("dialog[open] .fnd");
  await expect(dlg.locator(".fnd-sum")).toContainText("2 findings of fact and 2 conclusions");
  await expect(dlg.locator(".fnd-gaps li")).toHaveCount(1);
  await expect(dlg.locator(".fnd-gaps")).toContainText("Damages");
  await expect(dlg.locator(".fnd-preview pre")).toContainText("1. It is undisputed that Acme installed the roof.");
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await page.locator("dialog[open]").getByRole("button", { name: "Create the draft" }).click();
  const draft = await page.evaluate(() => caseData.drafts[0]);
  expect(draft.title).toBe("Proposed Findings of Fact and Conclusions of Law");
  expect(draft.html).toContain("Plaintiff has proved this element of Count I: A contract existed. (Finding 1)");
  expect(draft.html).toContain("How the evidence proves: Damages");

  const shown = await page.evaluate(() => AgentTools.get("proposed_findings").run({}, { caseData }));
  expect(shown.result.gaps.map(g => g.element)).toEqual(["Damages"]);
  const made = await page.evaluate(() => AgentTools.get("draft_proposed_findings").run({}, { caseData, claimEdit: () => null, fail: e => ({ error: e }) }));
  expect(made.result.draft).toBe("Proposed Findings of Fact and Conclusions of Law (2)");
  expect(made.result.notProved).toEqual(["Damages"]);
});
