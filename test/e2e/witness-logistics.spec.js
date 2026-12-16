// Witness logistics (#555): plan witnesses, flag the unconfirmed, draft a letter and the call sheet, and the agent tools
const { test, expect, openApp } = require("./helpers");

test("plan witnesses, flag the unconfirmed, draft a letter and the call sheet", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    caseData.partyRole = "PLAINTIFF";
    Object.assign(caseData.caseInfo, { plaintiff: "Ann Lee", defendant: "Bob Ray", caseNumber: "25-CV-1", court: "Superior Court" });
    People.add(caseData, { name: "Bea Friend", role: "Witness", contact: "555-0100" });
    People.add(caseData, { name: "Carl Clerk", role: "Witness" });
    renderAll();
    openWitnessLogistics();
  });
  const wl = page.locator("dialog[open] .wl");
  await wl.locator(".wl-trial [name=trialOn]").fill("2099-03-02");
  await wl.locator(".wl-trial [name=courthouse]").fill("100 Main St, Springfield");
  await wl.locator(".wl-trial [name=courthouse]").press("Enter");
  await expect(page.locator("dialog[open] .wl")).toBeVisible();
  const bea = wl.locator(".wl-entry", { hasText: "Bea Friend" });
  await bea.locator("[name=order]").fill("1");
  await bea.locator("[name=order]").press("Tab");
  await bea.locator("[name=minutes]").fill("45");
  await bea.locator("[name=minutes]").press("Tab");
  await bea.locator("[name=bring]").fill("Her calendar; the photos");
  await bea.locator("[name=bring]").press("Tab");
  await bea.getByRole("button", { name: "Mark confirmed today" }).click();
  await expect(wl.locator(".wl-entry", { hasText: "Bea Friend" }).locator(".wl-badge")).toContainText("Confirmed");
  const carl = wl.locator(".wl-entry", { hasText: "Carl Clerk" });
  await carl.locator("[name=attendance]").selectOption("subpoena");
  await expect(wl.locator(".wl-entry", { hasText: "Carl Clerk" }).locator(".wl-flags")).toContainText("No subpoena yet");
  await expect(wl.locator(".wl-entry", { hasText: "Carl Clerk" }).locator(".wl-badge")).toHaveText("Not confirmed");
  await wl.locator(".wl-preview summary").click();
  await expect(wl.locator(".wl-preview pre")).toContainText("! Not confirmed");
  if (process.env.SHOT) await page.locator("dialog[open]").screenshot({ path: process.env.SHOT });

  // The deadline list has the reminders
  const due = await page.evaluate(() => DeadlineRules.list(caseData).filter(e => e.type === "witness").map(e => e.title));
  expect(due).toEqual(expect.arrayContaining(["Serve a trial subpoena on Carl Clerk", "Confirm Carl Clerk will be at trial"]));

  // Letter
  await wl.locator(".wl-entry", { hasText: "Bea Friend" }).getByRole("button", { name: /Draft letter/ }).click();
  const letter = await page.evaluate(() => ({ title: caseData.drafts[0].title, html: caseData.drafts[0].html || caseData.drafts[0].content || "" }));
  expect(letter.title).toBe("Letter to witness Bea Friend");
  expect(letter.html).toContain("100 Main St, Springfield");
  expect(letter.html).toContain("Her calendar");
  expect(letter.html).toContain("Tell the truth");
});

test("the agent reads the call sheet and plans a witness", async ({ page }) => {
  await openApp(page);
  const out = await page.evaluate(async () => {
    startEmptyCase();
    People.add(caseData, { name: "Bea Friend", role: "Witness" });
    const ctx = { caseData, claimEdit: () => null, fail: e => ({ error: e }) };
    const set = await AgentTools.get("plan_witness").run({ name: "Bea Friend", day: "2099-03-02", order: 1, minutes: 20, attendance: "voluntary" }, ctx);
    const read = await AgentTools.get("witness_call_sheet").run({}, ctx);
    const bad = await AgentTools.get("plan_witness").run({ name: "Nobody" }, ctx);
    return { set: set.result, days: read.result.days, bad };
  });
  expect(out.set.ok).toBe(true);
  expect(out.days[0].day).toBe("2099-03-02");
  expect(out.days[0].witnesses[0].flags).toContain("Not confirmed");
  expect(out.bad.error).toContain("People");
});
