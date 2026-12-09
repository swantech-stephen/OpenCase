// Deemed admissions (#122): their RFAs are pinned and say when they'd be deemed admitted; ours that went
// unanswered can be treated as admitted; editing a fact keeps the fields its form doesn't show
const { test, expect, openApp } = require("./helpers");

test("requests for admission: their deadline is pinned, ours past due can be treated as admitted", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    caseData.partyRole = "PLAINTIFF";
    const soon = new Date(Date.now() - 20 * 864e5).toISOString().slice(0, 10);
    const long = new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10);
    caseData.interrogatories = [{ id: "i1", text: "State x.", response: "", servedBy: "DEFENDANT", status: "Pending", servedOn: long }];
    caseData.timeline = [
      { date: "2026-01-01", event: "Plaintiff signed the lease.", status: "Pending", servedBy: "DEFENDANT", servedOn: soon },
      { date: "2026-01-05", event: "Defendant received the notice.", status: "Pending", servedBy: "PLAINTIFF", servedOn: long, uid: "ev_keep" }
    ];
    renderAll();
  });
  const actions = page.locator("#actionItemsList");
  const groups = actions.locator(".action-group");
  await expect(groups.first()).toHaveAttribute("data-action-kind", "timeline");
  await expect(groups.first()).toContainText("deemed admitted on");
  await expect(groups.nth(1)).toHaveAttribute("data-action-kind", "deemed");
  await expect(groups.nth(2)).toHaveAttribute("data-action-kind", "interrogatories");

  await groups.nth(1).getByRole("button", { name: "Treat as admitted" }).click();
  await expect(actions.locator('[data-action-kind="deemed"]')).toHaveCount(0);
  const item = await page.evaluate(() => caseData.timeline[1]);
  expect(item.status).toBe("Admitted");
  expect(item.response).toMatch(/^Deemed admitted: no answer or objection was served by .* \(O\.C\.G\.A\. § 9-11-36\(a\)\(2\)\)\.$/);

  // Editing the fact keeps its uid and deemed date, and an extension can be entered
  await page.evaluate(() => { editingState = { category: "timeline", index: 1 }; renderTimeline(); });
  await page.fill("#edit-tl-served-extended", "2030-01-15");
  await page.evaluate(() => saveInlineEdit("timeline", 1));
  const edited = await page.evaluate(() => caseData.timeline[1]);
  expect(edited.uid).toBe("ev_keep");
  expect(edited.deemedAdmitted).toBe(item.deemedAdmitted);
  expect(edited.extendedTo).toBe("2030-01-15");
});
