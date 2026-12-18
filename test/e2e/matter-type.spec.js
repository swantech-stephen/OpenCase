// Kind of matter (#1071): a records matter hides the court tools and shows the Records menu; the guided start asks
const { test, expect, openApp } = require("./helpers");

test("a farm matter hides the court tools until shown again", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => startEmptyCase());
  const discovery = page.locator("summary", { hasText: "Discovery & court" });
  const records = page.locator("summary", { hasText: /^Records$/ });
  await expect(discovery).toBeVisible();
  await expect(records).toBeHidden();
  await expect(page.locator("#workspaceTabs [data-tab=discovery]")).toHaveCount(1);

  await page.evaluate(() => { openMatterType(); });
  const dlg = page.locator("dialog[open]");
  await dlg.getByText("Farm records").click();
  await dlg.getByRole("button", { name: "Save" }).click();

  await expect(page.locator("body")).toHaveAttribute("data-matter", "farm");
  await expect(discovery).toBeHidden();
  await expect(page.locator("summary", { hasText: "Motions & trial" })).toBeHidden();
  await expect(page.locator("#mockTrialBtn")).toBeHidden();
  await expect(records).toBeVisible();
  await expect(page.locator("#matterTypeLabel")).toHaveText("Farm");
  await expect(page.locator("#matterTitle")).toContainText("Farm records");
  await expect(page.locator("#workspaceTabs [data-tab=discovery]")).toHaveCount(0);
  expect(await page.evaluate(() => buildCaseChatContext())).toContain("Farm records (not a lawsuit)");
  if (process.env.MT_SHOT) {
    await records.click();
    await page.setViewportSize({ width: 1400, height: 900 });
    await page.screenshot({ path: process.env.MT_SHOT });
    await records.click();
  }

  // Show the court tools anyway
  await page.locator("#matterTypeLabel").click();
  await dlg.getByText("Show the court tools anyway").click();
  await dlg.getByRole("button", { name: "Save" }).click();
  await expect(discovery).toBeVisible();
  await expect(page.locator("#workspaceTabs [data-tab=discovery]")).toHaveCount(1);
  await page.evaluate(() => setShowCourtTools(false));

  // Undo puts it back to a lawsuit
  await expect(page.locator("#undoBtn")).toBeEnabled();
  await page.locator("#undoBtn").click();
  await expect(page.locator("body")).toHaveAttribute("data-matter", "lawsuit");
  await expect(discovery).toBeVisible();
});

test("the guided start asks what the matter is for and skips the court fields for records", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => startEmptyCase());
  await page.evaluate(() => { openGuidedStart(); });
  const dlg = page.locator("dialog[open]");
  await dlg.getByRole("button", { name: "Start" }).click();
  await expect(dlg.getByText("What is this for?")).toBeVisible();
  await expect(dlg.getByText("Which side are you on?")).toBeVisible();
  await dlg.getByText("Business records").click();
  await expect(dlg.getByText("Which side are you on?")).toBeHidden();
  await dlg.getByRole("button", { name: "Next" }).click();
  await expect(page.locator("body")).toHaveAttribute("data-matter", "business");
  await expect(dlg.getByRole("button", { name: "Upload records" })).toBeVisible();
});
