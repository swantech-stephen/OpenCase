// Spoliation (#521): preservation letter sent → nothing produced → motion drafted, citing the letter
const { test, expect, openApp } = require("./helpers");

test("an item asked to be kept and lost leads to a drafted motion", async ({ page }, info) => {
  await openApp(page);
  await page.evaluate(() => {
    caseData.caseInfo = { ...(caseData.caseInfo || {}), plaintiff: "Jane Doe", defendant: "Acme LLC", jurisdiction: "US" };
    const { letter } = PreservationLetters.add(caseData, { recipient: "Acme LLC", role: "party", items: ["Security camera video of aisle 4", "Incident report"] });
    PreservationLetters.markSent(caseData, letter.id, { date: "2026-02-01", method: "Certified mail" });
    renderAll(); openSpoliation();
  });
  const dlg = page.locator("dialog.app-dialog", { hasText: "Lost evidence" });
  await expect(dlg.locator(".spol-item")).toHaveCount(2);
  const first = dlg.locator('.spol-item[data-key="PL1#0"]');
  await first.locator("[name=state]").selectOption("lost");
  await first.locator("[name=lostOn]").fill("2026-02-20");
  await first.locator("[name=how]").fill("Recorded over after 30 days");
  await first.locator("[name=how]").press("Tab");
  await first.locator("[name=prejudice]").fill("It showed the spill with no warning sign");
  await first.locator("[name=prejudice]").press("Tab");
  await dlg.locator('.spol-item[data-key="PL1#1"] [name=state]').selectOption("produced");
  await dlg.locator('[name=remedy][value="fees"]').uncheck();
  await page.screenshot({ path: info.outputPath("spoliation.png") });
  await dlg.getByRole("button", { name: "Draft the motion" }).click();
  await page.waitForFunction(() => caseData.drafts[0] && caseData.drafts[0].type === "spoliation-motion");
  const html = await page.evaluate(() => caseData.drafts[0].html);
  expect(html).toContain("Preservation Letter PL1, dated February 1, 2026");
  expect(html).toContain("Recorded over after 30 days");
  expect(html).not.toContain("Incident report has never been produced");
  await page.evaluate(() => document.querySelectorAll("dialog[open]").forEach(d => d.close()));
  const r = await page.evaluate(async () => AgentTools.get("spoliation_status").run({}, { claimEdit: () => null, fail: e => ({ error: e }) }));
  expect(r.result.items.find(i => i.key === "PL1#0").state).toBe("lost");
});
