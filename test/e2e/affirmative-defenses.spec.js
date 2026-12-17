// Their affirmative defenses (#614): the window reads the Answer's defenses, flags the weak ones, adds contention
// discovery and drafts a motion to strike.
const { test, expect, openApp } = require("./helpers");

const ANSWER = [
  "ANSWER\n1. Admitted.\nAFFIRMATIVE DEFENSES\nFIRST AFFIRMATIVE DEFENSE\nPlaintiff's claims are barred by the statute of limitations.",
  "SECOND AFFIRMATIVE DEFENSE: Waiver\nPlaintiff waived any claim when she signed the move-out form on March 3, 2025.\nTHIRD AFFIRMATIVE DEFENSE\nDefendant reserves the right to assert additional defenses.\nWHEREFORE, Defendant prays for dismissal."
];

test("their affirmative defenses: flags, discovery about one, and a motion to strike", async ({ page }) => {
  await openApp(page);
  await page.evaluate(pages => {
    caseData.partyRole = "PLAINTIFF";
    caseData.caseInfo.plaintiff = "Avery Stone"; caseData.caseInfo.defendant = "Harbor Storage LLC";
    caseData.counts = [{ id: "c1", title: "Conversion", description: "", answer: "", servedBy: "PLAINTIFF" }];
    caseData.answer = { id: "Answer", pages: pages.map(rawText => ({ rawText })) };
    normalizeCaseData(); saveCaseState(); renderAll();
  }, ANSWER);

  await page.locator(".menu-item", { hasText: "Their affirmative defenses" }).evaluate(b => b.click());
  const box = page.locator("#affirmativeDefensesBox");
  await expect(box.locator(".ad-card")).toHaveCount(3);
  await expect(box.locator(".ad-summary")).toContainText("3 defenses; 2 flagged");
  const first = box.locator(".ad-card").nth(0);
  await expect(first.locator(".badge")).toHaveText("Statute of limitations");
  await expect(first.locator(".ad-flag")).toContainText("no facts");
  await expect(box.locator(".ad-card").nth(1)).not.toHaveClass(/is-flagged/);
  await expect(box.locator(".ad-card").nth(1)).toContainText("move-out form");
  if (process.env.SHOT) await page.locator(".app-dialog", { has: box }).screenshot({ path: process.env.SHOT });

  // Discovery about the first defense
  await first.getByRole("button", { name: "Ask about it in discovery" }).click();
  await expect(first.getByRole("button", { name: "Added to discovery" })).toBeDisabled();
  const asked = await page.evaluate(() => ({
    rog: caseData.interrogatories.filter(x => x.forDefense).map(x => x.text),
    rfp: caseData.documentRequests.filter(x => x.forDefense).map(x => x.text),
    side: caseData.interrogatories.find(x => x.forDefense).servedBy
  }));
  expect(asked.rog).toHaveLength(1);
  expect(asked.rog[0]).toMatch(/^State every fact that supports the FIRST AFFIRMATIVE DEFENSE \(Statute of limitations\)/);
  expect(asked.rfp).toHaveLength(1);
  expect(asked.side).toBe("PLAINTIFF");

  // Motion to strike the flagged ones
  await page.getByRole("button", { name: "Draft motion to strike the flagged ones" }).click();
  await expect.poll(() => page.evaluate(() => (caseData.drafts || []).map(d => d.title))).toContain("Motion to Strike Affirmative Defenses");
  const html = await page.evaluate(() => caseData.drafts[0].html);
  expect(html).toContain("12(f)");
  expect(html).toContain("FIRST AFFIRMATIVE DEFENSE");
  expect(html).toContain("THIRD AFFIRMATIVE DEFENSE");
  expect(html).not.toContain("SECOND AFFIRMATIVE DEFENSE");
});

test("the agent tool reviews the defenses the same way", async ({ page }) => {
  await openApp(page);
  await page.evaluate(pages => {
    caseData.answer = { id: "Answer", pages: pages.map(rawText => ({ rawText })) };
    normalizeCaseData(); saveCaseState();
  }, ANSWER);
  const r = await page.evaluate(async () => (await AgentTools.call("review_affirmative_defenses", {}, {})).result);
  expect(r.flagged).toBe(2);
  expect(r.defenses[0].page).toBe("Answer, Pg 1");
});
