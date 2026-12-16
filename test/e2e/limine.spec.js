// Motions in limine (#501): topics found in the case → added → omnibus motion drafted → ruling recorded and printed
const { test, expect, openApp } = require("./helpers");

test("motions in limine: suggestion added, manual topic, motion drafted, ruling recorded", async ({ page }, info) => {
  await openApp(page);
  await page.evaluate(() => {
    caseData.caseInfo = { ...(caseData.caseInfo || {}), plaintiff: "Jane Doe", defendant: "Acme LLC", jurisdiction: "GA" };
    CaseDocs.add(caseData, { name: "Answer.pdf", pages: [{ rawText: "Defendant denies the allegations. Plaintiff was arrested in 2019 for disorderly conduct." }] }, "answer");
    renderAll();
    openLimine();
  });
  const dlg = page.locator("dialog.app-dialog", { has: page.locator(".ml") });
  await expect(dlg.locator(".ml-suggest li")).toHaveCount(1);
  await expect(dlg.locator(".ml-suggest")).toContainText("arrested in 2019");
  await dlg.locator(".ml-suggest").getByRole("button", { name: "Add" }).click();
  await dlg.getByText("Add a topic").click();
  await dlg.locator(".ml-form [name=ground]").selectOption("insurance");
  await dlg.locator(".ml-form [name=what]").fill("That Acme is insured");
  await dlg.locator(".ml-form [name=why]").fill("Their witness list names the adjuster.");
  await dlg.locator(".ml-form [name=cites]").fill("Exhibit 4");
  await dlg.getByRole("button", { name: "Add topic" }).click();
  await expect(dlg.locator(".ml-table tbody tr")).toHaveCount(2);
  await expect(dlg.locator(".ml-table")).toContainText("O.C.G.A. § 24-4-404");
  await expect(dlg.locator(".ml-table")).toContainText("O.C.G.A. § 24-4-411");
  await page.screenshot({ path: info.outputPath("limine.png") });
  await dlg.locator('tr[data-m="ML1"] [name=result]').selectOption("granted");
  await expect.poll(() => page.evaluate(() => caseData.limine.motions[0].ruling.result)).toBe("granted");
  await dlg.getByRole("button", { name: "Draft the motion" }).click();
  await page.waitForFunction(() => caseData.drafts[0] && caseData.drafts[0].type === "limine");
  const html = await page.evaluate(() => caseData.drafts[0].html);
  expect(html).toContain("OMNIBUS MOTION IN LIMINE");
  expect(html).toContain("arrested in 2019");
  expect(html).toContain("Exhibit 4");
  expect(await page.evaluate(() => Limine.rulingsHtml(caseData))).toContain("Granted");
  const r = await page.evaluate(async () => AgentTools.get("draft_motion_in_limine").run({ add: { ground: "settlement", what: "The March settlement letter", why: "Offer to compromise.", cites: ["Exhibit 7"] }, draft: true, ids: ["ML3"] }, { claimEdit: () => null, fail: e => ({ error: e }) }));
  expect(r.result.added.id).toBe("ML3");
  expect(r.result.drafted).toContain("Motion in Limine: The March settlement letter");
});
