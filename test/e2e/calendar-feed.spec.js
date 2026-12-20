// Calendar on my phone (#1152): make the live link, the calendar's fetch has the case's court date from the cloud
// save, the agent tool shows it, and turning it off ends it.
const { test, expect, openApp } = require("./helpers");

test("Calendar on my phone: a live link with the case's dates", async ({ page }) => {
  await openApp(page);
  await page.evaluate(async () => {
    startEmptyCase();
    caseData.caseInfo.plaintiff = "Pat Doe"; caseData.caseInfo.defendant = "Acme LLC";
    caseData.clerkCalendarEvents = [{ date: "2027-03-04", time: "09:30", title: "Motion hearing", type: "Hearing", location: "Courtroom 4B" }];
    saveCaseState(); await saveCaseToCloud();
  });
  await page.evaluate(() => { openCalendarFeed(); });
  const dlg = page.locator("dialog.app-dialog", { hasText: "Calendar on my phone" });
  await dlg.getByRole("button", { name: "Make a calendar link" }).click();
  const shown = (await dlg.locator(".cf-url").textContent()).trim();
  expect(shown).toMatch(/^webcal:\/\/.+\/cal\/[0-9a-f]{40}\.ics$/);
  await expect(dlg.locator(".phone-qr-code svg")).toBeVisible();
  await expect(dlg.locator(".cf-seen")).toContainText("No calendar has checked it yet");
  if (process.env.SHOT) await dlg.screenshot({ path: process.env.SHOT });

  const path = new URL(shown.replace(/^webcal:/, "http:")).pathname;
  const res = await page.request.get(path);
  expect(res.status()).toBe(200);
  const ics = await res.text();
  expect(ics).toContain("SUMMARY:Motion hearing");
  expect(ics).toContain("X-WR-CALNAME:SuperSuit: Pat Doe v. Acme LLC");
  await dlg.getByRole("button", { name: "Close" }).click();

  const out = await page.evaluate(async () => {
    const ctx = { claimEdit: () => null, fail: e => ({ error: e }) }, T = AgentTools.get("calendar_on_phone");
    return (await T.run({}, ctx)).result;
  });
  expect(out.on).toBe(true);
  expect(out.link).toBe(shown);
  const again = page.locator("dialog.app-dialog", { hasText: "Calendar on my phone" });
  await expect(again.locator(".cf-seen")).toContainText("Last checked by a calendar");
  await again.getByRole("button", { name: "Turn the link off" }).click();
  await page.locator("dialog.app-dialog", { hasText: "Turn the link off" }).getByRole("button", { name: "Turn off" }).click();
  await expect(again.getByRole("button", { name: "Make a calendar link" })).toBeVisible();
  expect((await page.request.get(path)).status()).toBe(404);
});

test("Calendar on my phone is on the Phone apps shelf", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => startEmptyCase());
  await page.locator("#phoneAppsBtn").click();
  const card = page.locator("dialog[open] .pa-app-card[data-other='calendar']");
  await expect(card).toContainText("deadlines and court dates in your phone's own calendar");
  await card.getByRole("button", { name: "Set up the calendar link" }).click();
  await expect(page.locator("dialog.app-dialog", { hasText: "Calendar on my phone" }).getByRole("button", { name: "Make a calendar link" })).toBeVisible();
});
