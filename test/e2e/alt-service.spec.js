// Serve them another way (#554): log tries and a search, see the diligence check, draft the three papers,
// the deadline in the deadline list, and the agent tools.
const { test, expect, openApp } = require("./helpers");

test("log tries to serve, check diligence, draft the motion, declaration and order, and the agent tools", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    caseData.partyRole = "plaintiff";
    caseData.caseInfo.plaintiff = "Pat Lee";
    caseData.caseInfo.defendant = "Bob Ray";
    caseData.caseInfo.jurisdiction = "US";
    saveCaseState(); renderAll();
    openAltService();
  });
  const dlg = page.locator("dialog[open] .alts");
  await dlg.locator("[data-filed]").fill("2026-01-05");
  await dlg.locator("[data-filed]").dispatchEvent("change");
  const box = dlg.locator('[data-form="attempt"]');
  for (const [on, time, result] of [["2026-01-10", "09:15", "no-answer"], ["2026-01-14", "18:40", "not-home"], ["2026-01-21", "11:00", "evaded"]]) {
    await box.locator('[name="on"]').fill(on);
    await box.locator('[name="time"]').fill(time);
    await box.locator('[name="where"]').fill("12 Oak St, Macon");
    await box.locator('[name="by"]').fill("Sam Server");
    await box.locator('[name="result"]').selectOption(result);
    await box.getByRole("button", { name: "Add the try" }).click();
  }
  await expect(dlg.locator("h4").nth(1)).toHaveText("Tries to serve (3)");
  await expect(dlg.locator(".alts-checks .is-missing")).toHaveCount(1);
  const s = dlg.locator('[data-form="search"]');
  await s.locator('[name="what"]').fill("county property records");
  await s.locator('[name="what"]').press("Enter");   // Enter must not close the dialog
  await expect(dlg).toBeVisible();
  await s.getByRole("button", { name: "Add the search" }).click();
  await expect(dlg.locator(".alts-checks .is-missing")).toHaveCount(0);
  await expect(dlg.locator(".alts-verdict")).toContainText("look like the kind of diligence");
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await dlg.locator("[data-method]").selectOption("email");
  await dlg.getByRole("button", { name: "Draft the motion, declaration and order" }).click();
  const titles = await page.evaluate(() => caseData.drafts.slice(0, 3).map(d => d.title));
  expect(titles).toEqual(["Motion for Leave to Serve by Other Means", "Declaration of Diligence", "Proposed Order"]);
  const motion = await page.evaluate(() => caseData.drafts[0].html);
  expect(motion).toContain("Pat Lee asks the Court for leave to serve Bob Ray by email or text message");
  expect(motion).toContain("Fed. R. Civ. P. 4(e)(1)");

  const dl = await page.evaluate(() => DeadlineRules.list(caseData, { now: "2026-02-01" }).find(e => e.type === "service"));
  expect(dl.due).toBe("2026-04-05");

  const checked = await page.evaluate(() => AgentTools.get("service_diligence").run({}, { caseData }));
  expect(checked.result.ready).toBe(true);
  const logged = await page.evaluate(() => AgentTools.get("log_service_attempt").run({ attempt: { on: "2026-01-25", time: "19:30", where: "4 Elm St", by: "Sam Server", result: "moved" } },
    { caseData, claimEdit: () => null, fail: e => ({ error: e }) }));
  expect(logged.result.done).toEqual(["try A4"]);
});
