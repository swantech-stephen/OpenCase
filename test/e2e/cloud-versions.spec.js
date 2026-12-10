// Cloud versions (#130): a save from another device is a conflict, the replaced copy is kept, and can be loaded
const { test, expect, openApp, routeExternal, signIn, collectErrors } = require("./helpers");

test("saving over a newer cloud copy asks first, and the replaced copies are kept as cloud versions", async ({ page, browser }) => {
  const setNumber = (p, n) => p.evaluate(n => { caseData.caseInfo.caseNumber = n; saveCaseState(); renderAll(); }, n);
  const save = async p => { await p.click("#cloudSaveBtn"); };

  await openApp(page);
  await page.evaluate(() => startEmptyCase());
  await setNumber(page, "26-CV-0001");
  await save(page);
  await expect(page.locator("body")).toContainText("Saved to the cloud.");

  // Another device, same account: picks up the cloud copy, edits and saves
  const email = await page.evaluate(async () => (await (await fetch("/api/auth/me")).json()).user.email);
  const other = await browser.newContext({ baseURL: test.info().project.use.baseURL });
  await routeExternal(other);
  const second = await other.newPage();
  const errors = [];
  collectErrors(second, errors, "second device: ");
  await signIn(second, email);
  await openApp(second);
  expect(await second.evaluate(() => caseData.caseInfo.caseNumber)).toBe("26-CV-0001");
  await setNumber(second, "26-CV-0002");
  await save(second);
  await expect(second.locator("body")).toContainText("Saved to the cloud.");

  // The first device saves without having seen that: it is asked first
  await setNumber(page, "26-CV-0003");
  await save(page);
  const conflict = page.locator("dialog.app-dialog", { hasText: "The cloud copy is newer" });
  await expect(conflict).toContainText("The copy it replaces is kept under More → Cloud versions");
  await conflict.getByRole("button", { name: "Save anyway" }).click();
  await expect(page.locator("body")).toContainText("Saved to the cloud.");

  // Both earlier saves are kept; load the second device's
  await page.evaluate(() => { openCloudVersions(); });
  const list = page.locator("dialog.app-dialog", { hasText: "Cloud versions" });
  await expect(list.locator(".cloud-versions-list li")).toHaveCount(2);
  await expect(list.locator(".cloud-versions-list li").first()).toContainText("version 2");
  await list.locator(".cloud-versions-list li").first().getByRole("button", { name: "Load" }).click();
  await expect(page.locator("body")).toContainText("Choose Save to cloud to make it the cloud copy.");
  expect(await page.evaluate(() => caseData.caseInfo.caseNumber)).toBe("26-CV-0002");
  // Saving it now is not a conflict: this device last synced with the current cloud copy
  await save(page);
  await expect(page.locator("dialog.app-dialog", { hasText: "The cloud copy is newer" })).toHaveCount(0);
  // "Saved to the cloud." is already on the page from the earlier save, so wait for the version itself
  await expect.poll(() => page.evaluate(() => cloudVersion)).toBe(4);

  expect(errors).toEqual([]);
  await other.close();
});
