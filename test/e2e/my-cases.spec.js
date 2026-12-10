// More than one case per account (#200): create a second case, which starts empty; each keeps its own facts and
// cloud copy; switch between them from File → My cases; rename, archive and delete the second
const { test, expect, openApp, routeExternal, signIn, createUser, collectErrors } = require("./helpers");

test("an account keeps several cases and switches between them", async ({ browser, admin }) => {
  const ctx = await browser.newContext({ baseURL: test.info().project.use.baseURL });
  await routeExternal(ctx);
  const page = await ctx.newPage();
  const errors = [];
  collectErrors(page, errors);
  const email = `e2e-cases-${Date.now()}@example.test`;
  await createUser(admin, email);
  await signIn(page, email);
  await openApp(page);

  const addFact = text => page.evaluate(text => { caseData.timeline.push({ date: "2026-03-01", event: text, status: "Undisputed" }); saveCaseState(); renderAll(); }, text);
  const facts = () => page.evaluate(() => caseData.timeline.map(t => t.event));
  const menu = async item => { await page.locator("details.menu summary", { hasText: "File" }).click(); await page.locator("details.menu[open]").getByRole("button", { name: item, exact: true }).click(); };
  // Switching cases reloads the page: mark the old page, click, then wait for the new one to load
  const switchBy = async click => {
    await page.evaluate(() => { window.__beforeSwitch = true; });
    await click();
    await page.waitForFunction(() => !window.__beforeSwitch && window.caseStateLoaded === true && window.caseAccess, null, { timeout: 15_000 });
  };

  // The first case, saved to the cloud
  await page.evaluate(() => { caseData.caseInfo.plaintiff = "Hedgehog"; caseData.caseInfo.defendant = "Badger"; });
  await addFact("First case fact");
  await page.click("#cloudSaveBtn");
  await expect(page.locator("body")).toContainText("Saved to the cloud.");

  // A second case starts empty and says which case is open
  await menu("My cases");
  let dialog = page.locator("dialog[open]");
  await expect(dialog.locator(".case-access-list li").first()).toContainText("Hedgehog v. Badger");
  await dialog.locator("[name=name]").fill("Second matter");
  await switchBy(() => dialog.getByRole("button", { name: "Create and open" }).click());
  expect(await facts()).toEqual([]);
  await expect(page.locator("#caseAccessBanner")).toContainText("Case: Second matter");
  await addFact("Second case fact");
  await page.click("#cloudSaveBtn");
  await expect(page.locator("body")).toContainText("Saved to the cloud.");

  // Back to the first: its facts are untouched
  await page.locator("#caseAccessBanner").getByRole("button", { name: "My cases" }).click();
  dialog = page.locator("dialog[open]");
  await expect(dialog.locator(".case-access-list li", { hasText: "Second matter" })).toContainText("Open now");
  await switchBy(() => dialog.locator(".case-access-list li", { hasText: "Hedgehog v. Badger" }).getByRole("button", { name: "Open" }).click());
  expect(await facts()).toEqual(["First case fact"]);
  await expect(page.locator("#caseAccessBanner")).toContainText("Case: Hedgehog v. Badger");

  // A fresh browser picks up the open case from the cloud
  expect(await page.evaluate(async () => (await (await fetch("/api/case/load")).json()).caseData.length > 0)).toBe(true);

  // Rename, archive and delete the second case
  await menu("My cases");
  dialog = page.locator("dialog[open]");
  const second = dialog.locator(".case-access-list li", { hasText: "Second matter" });
  await second.getByRole("button", { name: "Rename" }).click();
  await dialog.locator("[name=rename]").fill("Renamed matter");
  await dialog.locator("[name=rename]").press("Enter");
  const renamed = dialog.locator(".case-access-list li", { hasText: "Renamed matter" });
  await renamed.getByRole("button", { name: "Archive" }).click();
  await expect(dialog.locator(".my-cases-heading")).toHaveText("Archived");
  await expect(page.locator("#caseAccessBanner")).toBeHidden();
  await renamed.getByRole("button", { name: "Delete" }).click();
  await page.locator("dialog[open]").last().getByRole("button", { name: "Delete for good" }).click();
  await expect(dialog.locator(".case-access-list li", { hasText: "Renamed matter" })).toHaveCount(0);
  const left = await page.evaluate(async () => (await (await fetch("/api/cases")).json()).cases.map(c => c.name));
  expect(left).toEqual(["Hedgehog v. Badger"]);
  expect(errors).toEqual([]);
  await ctx.close();
});
