// Email reminders (#180): File → Email reminders saves the choice, and a test email lists what's overdue in the cloud copy
const fs = require("fs");
const os = require("os");
const path = require("path");
const { test, expect, openApp } = require("./helpers");

test("turning on deadline emails and sending a test", async ({ page }) => {
  const port = new URL(test.info().project.use.baseURL).port;
  const mailLog = fs.readFileSync(path.join(os.tmpdir(), `opencase-e2e-mail-${port}.path`), "utf8");
  const before = fs.existsSync(mailLog) ? fs.readFileSync(mailLog, "utf8").length : 0;

  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    caseData.partyRole = "PLAINTIFF";
    caseData.caseInfo.caseNumber = "26-CV-0180";
    caseData.interrogatories = [{ id: "i1", servedBy: "DEFENDANT", text: "State your name.", response: "", servedOn: "2026-01-02" }];
    saveCaseState(); renderAll();
  });
  await page.click("#cloudSaveBtn");
  await expect(page.locator("body")).toContainText("Saved to the cloud.");

  await page.locator("details.menu summary", { hasText: "File" }).click();
  await page.getByRole("button", { name: "Email reminders" }).click();
  const dialog = page.locator("dialog.app-dialog");
  await expect(dialog).toContainText("A daily email to");
  await dialog.locator("[name=enabled]").check();
  await dialog.locator("[name=days]").selectOption("14");
  await dialog.getByRole("button", { name: "Save and send a test" }).click();
  await expect(page.locator("body")).toContainText("Test email sent to");

  const mail = fs.readFileSync(mailLog, "utf8").slice(before);
  expect(mail).toMatch(/Subject: .*overdue/i);
  expect(mail).toMatch(/interrogator/i);
  expect(mail).toContain("26-CV-0180");

  // The choice is kept
  await page.locator("details.menu summary", { hasText: "File" }).click();
  await page.getByRole("button", { name: "Email reminders" }).click();
  await expect(dialog.locator("[name=enabled]")).toBeChecked();
  await expect(dialog.locator("[name=days]")).toHaveValue("14");
  await dialog.getByRole("button", { name: "Cancel" }).click();
});
