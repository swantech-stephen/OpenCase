// Ask for more time: pick a deadline, add the request, ask them to agree, draft the motion and order, then move the date when granted.
const { test, expect, openApp } = require("./helpers");

test("ask for an extension, draft the motion and order, and move the date once granted", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data));
    const d = new Date(); d.setDate(d.getDate() + 9);
    caseData.clerkCalendarEvents = [{ date: d.toISOString().slice(0, 10), type: "Deadline", title: "Brief due on the motion" }];
    normalizeCaseData(); saveCaseState(); renderAll();
  });
  await page.evaluate(() => { openMoreTime(); });
  const dlg = page.locator(".more-time");
  const key = await dlg.locator("[data-mt-target] option", { hasText: "Brief due on the motion" }).getAttribute("value");
  await dlg.locator("[data-mt-target]").selectOption(key);
  const later = await page.evaluate(() => { const d = new Date(); d.setDate(d.getDate() + 40); return d.toISOString().slice(0, 10); });
  await dlg.locator("[data-mt-new]").fill(later);
  await dlg.locator("[data-mt-add]").click();
  await expect(dlg.locator(".notice-error")).toContainText("Say why");
  await dlg.locator("[data-mt-new]").fill(later);
  await dlg.locator("[data-mt-reason]").fill("The hearing transcript I need won't be ready until next month.");
  await dlg.locator("[data-mt-add]").click();
  await expect(dlg.locator(".mt-list li")).toHaveCount(1);
  await dlg.locator("[data-mt-letter]").click();
  await page.evaluate(() => document.getElementById("pleadingModal")?.close());
  await expect(dlg.locator("[data-mt-consent]")).toHaveValue("asked");
  await dlg.locator("[data-mt-consent]").selectOption("agreed");
  await dlg.locator("[data-mt-draft]").click();
  await page.evaluate(() => document.getElementById("pleadingModal")?.close());
  const drafts = await page.evaluate(() => caseData.drafts.slice(0, 3).map(d => d.title));
  expect(drafts[0]).toBe("Consent Motion for Extension of Time");
  expect(drafts[1]).toContain("Proposed order");
  expect(await page.evaluate(() => caseData.drafts[0].html)).toMatch(/Fed\. R\. Civ\. P\. 6\(b\)\(1\)|O\.C\.G\.A\. § 9-11-6\(b\)/);
  await dlg.locator("[data-mt-status]").selectOption("Granted");
  await page.screenshot({ path: process.env.MT_SHOT || "test-results/more-time.png" });
  await dlg.locator("[data-mt-apply]").click();
  expect(await page.evaluate(() => caseData.clerkCalendarEvents[0].date)).toBe(later);
  const r = await page.evaluate(() => AgentTools.get("ask_for_more_time").run({}, { claimEdit: () => null, fail: e => ({ error: e }) }));
  expect(r.result.requests[0].status).toBe("Granted");
});
