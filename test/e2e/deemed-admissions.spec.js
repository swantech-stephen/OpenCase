// Missed requests for admission: the overdue warning opens the window; answer each, give the reasons, draft the motion.
const { test, expect, openApp } = require("./helpers");

test("answer missed requests for admission and draft the motion to withdraw them", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data));
    const d = new Date(); d.setDate(d.getDate() - 60);
    const servedOn = d.toISOString().slice(0, 10);
    const theirs = caseData.partyRole === "DEFENDANT" ? "PLAINTIFF" : "DEFENDANT";
    caseData.timeline.push({ servedBy: theirs, servedOn, event: "Admit that the straw house was built without a permit.", status: "Pending" },
      { servedBy: theirs, servedOn, event: "Admit that you invited the wolf inside.", status: "Pending" });
    normalizeCaseData(); saveCaseState(); renderAll();
  });
  await page.evaluate(() => { openDeemedAdmissions(); });
  const dlg = page.locator(".deemed-admissions");
  const n = await page.evaluate(() => DeemedAdmissions.overdue(caseData).length);
  expect(n).toBeGreaterThanOrEqual(2);
  await expect(dlg.locator(".da-items > li")).toHaveCount(n);
  await expect(dlg.locator(".da-items > li", { hasText: "without a permit" })).toHaveCount(1);
  await expect(dlg.locator(".da-todo li")).toHaveCount(4);
  for (let i = 0; i < n; i++) await dlg.locator("[data-da-answer]").nth(i).fill("Denied.");
  await dlg.locator(".da-items > li", { hasText: "without a permit" }).locator("[data-da-answer]").fill("Denied. The county permit is Exhibit 4.");
  await dlg.locator("[data-da-reason]").fill("The requests were mailed to my old address and reached me late.");
  await dlg.locator("[data-da-merits]").fill("Both are untrue: the permit and the doorbell video show it.");
  await dlg.locator("[data-da-prejudice]").fill("Discovery is still open and no trial date is set.");
  await dlg.locator("[data-da-save]").click();
  await expect(dlg.locator(".da-ready")).toBeVisible();
  await page.screenshot({ path: process.env.DA_SHOT || "test-results/deemed.png" });
  await dlg.locator("[data-da-draft]").click();
  await page.evaluate(() => document.getElementById("pleadingModal")?.close());
  const d = await page.evaluate(() => caseData.drafts[0]);
  expect(d.title).toBe("Motion to withdraw deemed admissions");
  expect(d.html).toContain("EXHIBIT A");
  expect(d.html).toContain("The county permit is Exhibit 4.");
  const r = await page.evaluate(() => AgentTools.get("deemed_admissions").run({}, { claimEdit: () => null, fail: e => ({ error: e }) }));
  expect(r.result.requests.length).toBe(n);
  expect(r.result.missing).toEqual([]);
});
