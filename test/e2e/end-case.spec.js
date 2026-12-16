// Ending the case (#503): settle, work through the close-out checklist, draft the dismissal and close the case,
// which sets aside the hearings after it; reopening puts them back
const { test, expect, openApp } = require("./helpers");

test("settle, close out, draft the dismissal and close the case", async ({ page }, info) => {
  await openApp(page);
  await page.evaluate(() => {
    caseData.partyRole = "PLAINTIFF";
    caseData.clerkCalendarEvents = [{ type: "Hearing", date: "2099-02-01", time: "09:30", title: "Motion to compel hearing", location: "Courtroom 4" }];
    saveCaseState(); renderAll();
    openEndCase();
  });
  const dlg = page.locator("dialog.app-dialog", { hasText: "Ways to end the case" });
  await expect(dlg.locator(".end-case-options li")).toHaveCount(3);
  await expect(dlg).toContainText("41(a)");

  await dlg.locator('[name="paymentDue"]').fill("2099-01-10");
  await dlg.locator('[name="paymentDue"]').dispatchEvent("change");
  await expect.poll(() => page.evaluate(() => caseData.clerkCalendarEvents.filter(e => e.endCase).length)).toBe(1);
  await dlg.locator('[data-key="agreement"]').check();
  await dlg.locator('[data-key="payment"]').check();
  await expect.poll(() => page.evaluate(() => caseData.clerkCalendarEvents.filter(e => e.endCase).length)).toBe(0);
  await expect(dlg.locator('[data-key="agreement"]')).toBeChecked();
  await page.screenshot({ path: info.outputPath("end-case.png") });

  await dlg.locator('[name="prejudice"][value="with"]').check();
  await dlg.locator('[name="fees"]').check();
  await dlg.getByRole("button", { name: "Draft it" }).click();
  const draft = await page.evaluate(() => ({ type: caseData.drafts[0].type, title: caseData.drafts[0].title, html: caseData.drafts[0].html || caseData.drafts[0].content || "" }));
  expect(draft.type).toBe("dismissal");
  expect(draft.title).toBe("Notice of voluntary dismissal");
  await page.keyboard.press("Escape");
  await page.evaluate(() => document.querySelectorAll("dialog[open]").forEach(d => d.close()));

  // The agent sees the same checklist and closes the case
  const ctx = "({ claimEdit: () => null, fail: e => ({ error: e }) })";
  const status = await page.evaluate(() => AgentTools.get("end_case_status").run({}, {}));
  expect(status.result.checklist.find(i => i.key === "dismissal").done).toBe("");
  const closed = await page.evaluate(c => AgentTools.get("update_case_close_out").run({ checked: { dismissal: true }, close: true, closedOn: "2026-12-16", outcome: "settled" }, eval(c)), ctx);
  expect(closed.result.setAside).toBe(1);
  expect(await page.evaluate(() => caseData.clerkCalendarEvents.length)).toBe(0);

  await page.evaluate(() => openEndCase());
  const again = page.locator("dialog.app-dialog", { hasText: "Ways to end the case" });
  await expect(again.locator(".end-case-closed")).toContainText("2026-12-16");
  await again.getByRole("button", { name: "Reopen the case" }).click();
  await expect(again.locator(".end-case-closed")).toHaveCount(0);
  expect(await page.evaluate(() => caseData.clerkCalendarEvents.map(e => e.title))).toEqual(["Motion to compel hearing"]);
});
