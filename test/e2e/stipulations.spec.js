// Stipulations (#478): suggestions from admitted facts, adding one marks the fact Stipulated in the chronology,
// signing, the joint stipulation draft, and the agent tools.
const { test, expect, openApp } = require("./helpers");

test("stipulate an admitted fact, sign it, draft the joint stipulation, and the agent tools", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    caseData.timeline = [
      { date: "2025-05-01", event: "Acme installed the roof.", status: "Admitted", response: "Admitted." },
      { date: "2025-06-10", event: "The roof leaked.", status: "Denied" }
    ];
    caseData.correspondence = [{ id: "C1", type: "conference", with: "Opposing counsel", date: "2026-05-02", summary: "They agree the contract price was $12,000." }];
    saveCaseState(); renderAll();
    openStipulations();
  });
  const dlg = page.locator("dialog[open] .stip");
  await expect(dlg.locator(".stip-suggest li")).toHaveCount(2);
  await dlg.locator(".stip-suggest li").first().getByRole("button", { name: "Add" }).click();
  await expect(dlg.locator(".stip-list:not(.stip-suggest) li")).toHaveCount(1);
  await dlg.locator(".stip-suggest li").first().getByRole("button", { name: "Reword and add" }).click();
  await expect(dlg.locator("[data-new-text]")).toHaveValue("They agree the contract price was $12,000.");
  await dlg.locator("[data-new-text]").fill("The contract price was $12,000.");
  await dlg.getByRole("button", { name: "Add", exact: true }).click();
  await expect(dlg.locator(".stip-list:not(.stip-suggest) li")).toHaveCount(2);
  await expect(dlg.locator(".stip-suggest")).toHaveCount(0);
  await dlg.locator(".stip-list li").first().locator("[data-signed]").check();
  await expect(dlg.locator(".stip-count")).toContainText("1 signed");
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await dlg.getByRole("button", { name: "Draft joint stipulation" }).click();
  const draft = await page.evaluate(() => caseData.drafts[0]);
  expect(draft.title).toBe("Joint Stipulation of Facts");
  expect(JSON.stringify(draft)).toContain("The contract price was $12,000.");
  await page.keyboard.press("Escape");

  await expect(page.locator('.timeline-item[data-timeline-index="0"] .badge-stipulated')).toBeVisible();
  await expect(page.locator('.timeline-item[data-timeline-index="1"] .badge-stipulated')).toHaveCount(0);

  const listed = await page.evaluate(() => AgentTools.get("list_stipulations").run({}, {}));
  expect(listed.result.total).toBe(2);
  const added = await page.evaluate(() => AgentTools.get("add_stipulation").run({ text: "The roof leaked.", source: "signed", source_label: "Signed stipulation, Exhibit 3", fact: 2 },
    { claimEdit: () => null, fail: e => ({ error: e }) }));
  expect(added.result.id).toBe("ST3");
  await expect(page.locator('.timeline-item[data-timeline-index="1"] .badge-stipulated')).toBeVisible();
});
