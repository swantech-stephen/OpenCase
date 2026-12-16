// Interpreter and accessibility requests (#492): add one for a hearing, draft the letter, mark it sent; next steps remind.
const { test, expect, openApp } = require("./helpers");

test("add an interpreter request for a hearing, draft it and mark it sent", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data));
    const d = new Date(); d.setDate(d.getDate() + 10);
    caseData.clerkCalendarEvents = [{ date: d.toISOString().slice(0, 10), type: "Hearing", title: "Motion hearing" }];
    normalizeCaseData(); saveCaseState(); renderAll();
  });
  await page.evaluate(() => { openCourtAccess(); });
  const dlg = page.locator(".court-access");
  await dlg.locator("[data-ca-add]").click();
  await expect(dlg.locator(".notice-error")).toContainText("Name the language");
  await dlg.locator("[data-ca-detail]").fill("Spanish (Mexican)");
  await dlg.locator("[data-ca-hearing]").selectOption({ index: 1 });
  await dlg.locator("[data-ca-add]").click();
  await expect(dlg.locator(".ca-list li")).toHaveCount(1);
  await expect(dlg.locator(".ca-list li")).toContainText("Spanish (Mexican)");
  await page.screenshot({ path: process.env.CA_SHOT || "test-results/court-access.png" });
  const steps = await page.evaluate(() => ProSeGuide.nextSteps(caseData, { limit: 0 }).map(s => s.id));
  expect(steps).toContain("court-access");
  await dlg.locator("[data-ca-draft]").click();
  await page.keyboard.press("Escape");
  const draft = await page.evaluate(() => caseData.drafts[0]);
  expect(draft.title).toContain("Request for spoken-language interpreter");
  expect(draft.html).toContain("Spanish (Mexican) interpreter");
  await page.locator(".court-access").last().locator("[data-ca-status]").selectOption("Sent");
  expect(await page.evaluate(() => caseData.accessRequests[0].status)).toBe("Sent");
  const r = await page.evaluate(() => AgentTools.get("court_access").run({ add: { kind: "sign", who: "Brick Mason", detail: "ASL" } }, { claimEdit: () => null, fail: e => ({ error: e }) }));
  expect(r.result.added.kind).toBe("sign");
});
