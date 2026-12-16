// Court day kit (#506): a hearing on the calendar → Next steps links the kit → the kit lists the papers → printable.
const { test, expect, openApp } = require("./helpers");

test("a hearing's court day kit opens from Next steps and prints", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    const d = new Date(Date.now() + 2 * 864e5 - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    caseData.caseInfo = { ...(caseData.caseInfo || {}), plaintiff: "Jane Doe", defendant: "Roe LLC", caseNumber: "25-CV-1" };
    caseData.clerkCalendarEvents = [{ type: "Hearing", date: d, time: "09:30", title: "Hearing: Motion to Compel", location: "Main Courthouse, Room 4D" }];
    caseData.drafts = [{ title: "Motion to Compel Discovery", html: "<p>x</p>" }, { title: "Motion for Summary Judgment", html: "<p>x</p>" }];
    renderAll();
  });
  const step = page.getByRole("button", { name: "Court day kit" }).first();
  await expect(step).toBeVisible();
  await step.click();
  const kit = page.locator(".court-day");
  await expect(kit).toContainText("Arrive by 09:00");
  await expect(kit).toContainText("Motion to Compel Discovery");
  await expect(kit).not.toContainText("Summary Judgment");
  await expect(kit).toContainText("in 2 days");
  await expect(kit.locator("a", { hasText: "map" })).toHaveAttribute("href", /Room%204D/);
  // Ticks are saved with the case and shown again (#557)
  await kit.locator(".cdk-tick", { hasText: "A photo ID" }).locator("input").check();
  expect(await page.evaluate(() => Object.values(caseData.courtDay)[0].checked)).toEqual(["A photo ID"]);
  await expect(kit).toContainText("Three copies (the court, the other side, you) of: Motion to Compel Discovery");
  if (process.env.SHOT) await page.locator("dialog[open]").screenshot({ path: process.env.SHOT });
  await page.screenshot({ path: test.info().outputPath("court-day.png") });
  const [popup] = await Promise.all([page.waitForEvent("popup"), kit.locator("[data-cdk-print]").click()]);
  await expect(popup.locator("h1")).toHaveText("Hearing: Motion to Compel");
  await expect(popup.locator("body")).toContainText("Your Honor");
  await popup.close();
  const out = await page.evaluate(() => AgentTools.get("court_day_kit").run({}, { fail: e => ({ error: e }) }));
  expect(out.result.where.arrive).toBe("09:00");
});
