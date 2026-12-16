// Dates I can't make (#568): add a range, the conflicts show in the window, the deadline list and hearing prep,
// the paragraph drafts without the reason, and the agent tools.
const { test, expect, openApp } = require("./helpers");

test("unavailable dates flag a hearing and a deadline, draft the paragraph, and the agent tools", async ({ page }) => {
  await openApp(page);
  const day = n => page.evaluate(n => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); }, n);
  const [h, dl, from, to] = [await day(10), await day(11), await day(9), await day(12)];
  await page.evaluate(([h, dl]) => {
    startEmptyCase();
    caseData.clerkCalendarEvents = [
      { date: h, type: "Hearing", title: "Hearing on motion to compel" },
      { date: dl, type: "Deadline", title: "Reply brief due" }
    ];
    saveCaseState(); renderAll();
    openUnavailableDates();
  }, [h, dl]);
  const dlg = page.locator("dialog[open] .unavailable-dates");
  await expect(dlg).toBeVisible();
  await expect(dlg.locator(".ud-conflicts")).toHaveCount(0);
  await dlg.locator('input[name="from"]').fill(from);
  await dlg.locator('input[name="to"]').fill(to);
  await dlg.locator('input[name="reason"]').fill("work trip");
  await dlg.getByRole("button", { name: "Add", exact: true }).click();
  await expect(dlg.locator(".ud-add")).toHaveCount(1);
  await dlg.locator('input[name="from"]').fill(await day(60));
  await dlg.locator('input[name="from"]').press("Enter");
  await expect(dlg.locator(".ud-list li")).toHaveCount(2);
  await dlg.locator(".ud-list li").nth(1).getByRole("button", { name: /Remove/ }).click();
  await expect(dlg.locator(".ud-list li")).toHaveCount(1);
  await expect(dlg.locator('[data-ud-conflict="hearing"]')).toContainText("Hearing on motion to compel");
  await expect(dlg.locator('[data-ud-conflict="deadline"]')).toContainText("Reply brief due");
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await dlg.getByRole("button", { name: "Draft the paragraph" }).click();
  await expect(dlg.locator("[data-ud-paragraph]")).toContainText("unavailable on the following dates");
  await expect(dlg.locator("[data-ud-paragraph]")).not.toContainText("work trip");
  expect(await page.evaluate(() => caseData.drafts[0].title)).toBe("Dates unavailable");
  await page.keyboard.press("Escape");

  await page.evaluate(() => { openDeadlines(); });
  await expect(page.locator("dialog[open] [data-away]")).toContainText("Finish early or ask for more time now");
  await page.keyboard.press("Escape");
  await page.evaluate(() => { openHearingPrep(); });
  await expect(page.locator("dialog[open] [data-hp-away]")).toContainText("Ask the court early to reset this hearing");
  await page.keyboard.press("Escape");

  const listed = await page.evaluate(() => AgentTools.get("list_unavailable_dates").run({}, {}));
  expect(listed.result.conflicts.map(c => c.kind)).toEqual(["hearing", "deadline"]);
  const added = await page.evaluate(d => AgentTools.get("add_unavailable_dates").run({ from: d, reason: "doctor" }, { claimEdit: () => null, fail: e => ({ error: e }) }), await day(40));
  expect(added.result.added.id).toBeTruthy();
  const removed = await page.evaluate(id => AgentTools.get("add_unavailable_dates").run({ remove_id: id }, { claimEdit: () => null, fail: e => ({ error: e }) }), added.result.added.id);
  expect(removed.result.removed).toBe(added.result.added.id);
  expect(await page.evaluate(() => UnavailableDates.list(caseData).length)).toBe(1);
});
