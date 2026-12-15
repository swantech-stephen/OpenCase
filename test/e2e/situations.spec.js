// Step-by-step help: the protective order / motion to compel walkthrough follows the case and hands a step to the chat
const { test, expect, openApp, fakeModel } = require("./helpers");

test("step-by-step help: protective order and motion to compel", async ({ page }) => {
  await fakeModel(page);
  await openApp(page);
  await page.evaluate(() => {
    caseData.caseInfo = Object.assign(caseData.caseInfo || {}, { jurisdiction: "GA" });
    caseData.documents = (caseData.documents || []).concat([{ id: "Exhibit 99", name: "Motion for Protective Order.pdf", tags: [], pages: [{ rawText: "Defendant moves for a protective order." }] }]);
    caseData.service = (caseData.service || []).concat([{ id: "sv1", direction: "on-us", paper: "Motion for Protective Order", kind: "motion", on: "2099-01-02" }]);
  });
  await page.locator("summary, button").filter({ hasText: /^Case$/ }).first().click();
  await page.getByText("Step-by-step help").first().click();
  const dialog = page.locator("dialog.app-dialog");
  await dialog.getByText("They asked for a protective order").click();
  await expect(dialog.locator(".situation-step").first()).toHaveClass(/is-done/);
  await expect(dialog.getByText("2099-02-01")).toBeVisible();
  await expect(dialog.getByText("not legal advice")).toBeVisible();
  await expect(dialog.locator(".situation-next")).toHaveCount(1);

  // Hand the current step to the chat
  await dialog.locator(".is-current [data-ask-step]").click();
  await expect(page.locator("dialog.app-dialog .situation")).toHaveCount(0);
  await expect(page.locator("#chatMessages .chat-msg").first()).toContainText("not legal advice");
});
