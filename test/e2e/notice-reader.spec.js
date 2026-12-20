// Notices and decision letters (#1211): read a notice, see its deadline counted from "within 15 days of the date of
// this notice", keep it so the deadline is on the calendar, open the area it belongs in, and the agent tool.
const { test, expect, openApp } = require("./helpers");

const NOTICE = `City of Riverton Code Enforcement\nDate: 04/10/2027\nNOTICE OF VIOLATION\nYou are in violation of Municipal Code 8.12 (tall grass and weeds).\nFine: $150.00\nYou may request a hearing within 15 days of the date of this notice. A re-inspection will follow.`;

test("notice reader: read, keep with its deadline, open the area, agent tool", async ({ page }) => {
  await openApp(page);
  await page.evaluate(t => {
    caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data));
    caseData.exhibits = [...(caseData.exhibits || []), { id: "X", userDescription: "City letter", pages: [{ rawText: t }] }];
    normalizeCaseData(); window.aiAvailable = false; saveCaseState(); renderAll(); openNoticeReader();
  }, NOTICE);
  const dialog = page.locator("dialog.app-dialog", { hasText: "Notices and decision letters" });
  await expect(dialog.locator("[data-nt-ex] option", { hasText: "(looks like one)" })).toHaveCount(1);
  const v = await page.evaluate(() => String(CaseDocs.exhibits(caseData).findIndex(x => x.userDescription === "City letter")));
  await dialog.locator("[data-nt-ex]").selectOption(v);
  await dialog.getByRole("button", { name: "Read the notice" }).click();
  await expect(dialog.locator(".nt-table")).toContainText("City of Riverton Code Enforcement");
  await expect(dialog.locator(".nt-table")).toContainText("within 15 days of the notice's date");
  await expect(dialog.locator(".nt-due")).toContainText("2027-04-25");
  await expect(dialog).toContainText("It looks like it belongs in Code enforcement");
  if (process.env.SHOT) await dialog.screenshot({ path: process.env.SHOT });
  await dialog.getByRole("button", { name: "Keep it and add the deadline" }).click();
  await expect(dialog.locator(".nt-item")).toHaveCount(1);
  await expect(dialog.locator(".nt-badge")).toContainText("Due 2027-04-25");
  const cal = await page.evaluate(() => DeadlineRules.list(caseData, { now: new Date("2027-04-12T12:00:00Z") }).filter(e => e.kind === "notice").map(e => [e.due, e.title, e.rule]));
  expect(cal).toHaveLength(1);
  expect(cal[0][0]).toBe("2027-04-25");
  expect(cal[0][1]).toBe("Request a hearing: notice from City of Riverton Code Enforcement dated 2027-04-10");
  expect(cal[0][2]).toContain("within 15 days of the date of this notice");

  await dialog.getByRole("button", { name: "Open Code enforcement" }).click();
  await expect(page.locator("dialog.app-dialog", { hasText: "Notices and decision letters" })).toHaveCount(0);
  await expect(page.locator("dialog.app-dialog").last()).toContainText(/code/i);

  const id = await page.evaluate(() => CaseDocs.exhibits(caseData).find(x => x.userDescription === "City letter").id);
  const r = await page.evaluate(async id => (await AgentTools.call("notices", { read: id }, { caseData, run: { mode: "agent" }, claimEdit: () => null })).result, id);
  expect(r.read.deadline.due).toBe("2027-04-25");
  expect(r.read.areas[0]).toBe("Code enforcement");
  expect(r.notices).toHaveLength(1);
});
