// Take a deposition: add a witness outside the case, see the checklist, draft the notice, put it on the calendar.
const { test, expect, openApp } = require("./helpers");

test("plan a deposition, draft the notice and put it on the calendar", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data));
    normalizeCaseData(); saveCaseState(); renderAll();
  });
  await page.evaluate(() => { openDepoNotices(); });
  const dlg = page.locator(".depo-notices");
  await dlg.locator("[data-dn-add]").click();
  await expect(dlg.locator(".notice-error")).toContainText("Name who");
  await dlg.locator("[data-dn-deponent]").fill("Mr. Wolf");
  await dlg.locator("[data-dn-kind]").selectOption("nonparty");
  await expect(dlg.locator("[data-dn-deponent]")).toHaveValue("Mr. Wolf");
  const when = await page.evaluate(() => { const d = new Date(); d.setDate(d.getDate() + 21); return d.toISOString().slice(0, 10); });
  await dlg.locator("[data-dn-date]").fill(when);
  await dlg.locator("[data-dn-place]").fill("Straw Street Courthouse Annex, Room 2");
  await dlg.locator("[data-dn-documents]").fill("Receipts for building materials");
  await dlg.locator("[data-dn-add]").click();
  await expect(dlg.locator(".dn-list > li")).toHaveCount(1);
  await expect(dlg.locator(".dn-check li.todo")).toContainText(["Subpoena Mr. Wolf"]);
  await dlg.locator("[data-dn-reporter]").fill("Brick Court Reporting");
  await dlg.locator("[data-dn-reporter]").press("Tab");
  await expect(dlg.locator(".dn-check li.ok")).toContainText(["Court reporter: Brick Court Reporting"]);
  await dlg.locator("[data-dn-status]").selectOption("Noticed");
  expect(await page.evaluate(() => caseData.clerkCalendarEvents.filter(e => e.type === "Deposition").length)).toBe(1);
  await page.screenshot({ path: process.env.DN_SHOT || "test-results/depo-notices.png" });
  await dlg.locator("[data-dn-draft]").click();
  await page.evaluate(() => document.getElementById("pleadingModal")?.close());
  const d = await page.evaluate(() => caseData.drafts[0]);
  expect(d.title).toBe("Notice of deposition: Mr. Wolf");
  expect(d.html).toContain("Receipts for building materials");
  expect(d.html).toContain("subpoena compelling attendance");
  const r = await page.evaluate(() => AgentTools.get("plan_deposition").run({}, { claimEdit: () => null, fail: e => ({ error: e }) }));
  expect(r.result.depositions[0].deponent).toBe("Mr. Wolf");
});
