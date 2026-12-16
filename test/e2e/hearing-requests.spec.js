// Ask for a hearing: add a request, draft it, record the date the court set (on the calendar), draft the notice
const { test, expect, openApp } = require("./helpers");

test("request a hearing on a motion, set it, and draft the notice of hearing", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    caseData.partyRole = "PLAINTIFF";
    Object.assign(caseData.caseInfo, { plaintiff: "Ann Lee", defendant: "Bob Ray", caseNumber: "25-CV-1", court: "District Court", jurisdiction: "US" });
    renderAll();
    openHearingRequests();
  });
  const box = page.locator("dialog[open] .hearing-requests");
  await expect(box.locator(".hr-intro")).toContainText("up to the court");
  await box.locator("[data-hr-motion]").fill("Motion to Compel Discovery");
  await box.locator("[data-hr-filed]").fill("2026-03-01");
  await box.getByRole("button", { name: "Add" }).click();
  const row = box.locator("[data-hr-id]").first();
  await expect(row).toContainText("Motion filed 2026-03-01");
  await expect(row).toContainText("File the request for a hearing");

  await row.getByRole("button", { name: "Draft the request" }).click();
  await page.evaluate(() => document.getElementById("pleadingModal")?.close());
  expect(await page.evaluate(() => caseData.drafts[0].title)).toBe("Request for Oral Hearing: Motion to Compel Discovery");

  await row.locator("[data-hr-date]").fill("2099-04-20");
  await row.locator("[data-hr-time]").fill("09:30");
  await row.locator("[data-hr-where]").fill("Courtroom 4");
  await row.getByRole("button", { name: "Save and add to calendar" }).click();
  await expect(box.locator("[data-hr-id]").first()).toContainText("Serve the notice of hearing on every party by 2099-04-06");
  await box.locator("[data-hr-id]").first().getByRole("button", { name: "Draft the notice of hearing" }).click();
  await page.evaluate(() => document.getElementById("pleadingModal")?.close());
  const state = await page.evaluate(() => ({ title: caseData.drafts[0].title, html: caseData.drafts[0].html || caseData.drafts[0].content || "", cal: caseData.clerkCalendarEvents.map(e => [e.date, e.type]) }));
  expect(state.title).toBe("Notice of Hearing: Motion to Compel Discovery");
  expect(state.cal).toContainEqual(["2099-04-20", "Hearing"]);
  await page.screenshot({ path: "test-results/hearing-requests.png" });
});
