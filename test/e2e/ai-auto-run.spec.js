// New uploads go to the AI only when "Run AI on new uploads" is on (#105); otherwise the document's button runs it
const { test, expect, openApp, fixture, fakeModel } = require("./helpers");

test("uploads wait for Analyze unless auto-run is on", async ({ page }) => {
  const model = await fakeModel(page);
  await openApp(page);
  await page.evaluate(() => startEmptyCase());
  await page.waitForFunction(() => window.aiAvailable === true, null, { timeout: 10_000 });

  await page.setInputFiles("#fileInput", fixture("medical.pdf"));
  await expect(page.locator("body")).toContainText("Choose Analyze on the exhibit when you want the AI to read it");
  expect(model.requests.length).toBe(0);
  const card = page.locator('.exhibit-card[data-ref-index="0"]');
  await card.getByRole("button", { name: "Analyze", exact: true }).click();
  await expect.poll(() => model.requests.length).toBeGreaterThan(0);
  await expect(card.getByRole("button", { name: "Re-analyze" })).toBeVisible({ timeout: 15_000 });

  // Turn auto-run on in AI settings: the next upload is analyzed straight away
  await page.evaluate(() => { openAiSettings(); });
  await page.check("#aiAutoRun");
  await page.locator("#aiSettingsForm").getByRole("button", { name: "Save" }).click();
  expect(await page.evaluate(() => aiAutoRunEnabled())).toBe(true);
  const before = model.requests.length;
  await page.setInputFiles("#fileInput", fixture("notes.txt"));
  await expect.poll(() => model.requests.length, { timeout: 15_000 }).toBeGreaterThan(before);
});
