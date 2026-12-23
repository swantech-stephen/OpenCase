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

  // Search all matters (#1371): a word that is only in the second matter is found from the first
  await menu("Search all matters");
  dialog = page.locator("dialog[open]");
  await dialog.locator("[name=q]").fill("second case");
  await dialog.locator("[name=q]").press("Enter");
  await expect(dialog.locator(".search-all-status")).toHaveText("Found in 1 of your other matters.");
  await expect(dialog.locator(".search-all-matter h3")).toContainText("Second matter");
  await expect(dialog.locator(".search-all-hit mark")).toHaveText("Second case");
  // Nothing of the open matter is listed, and a word nowhere says so
  await dialog.locator("[name=q]").fill("first case");
  await dialog.locator("[name=q]").press("Enter");
  await expect(dialog.locator(".search-all-status")).toHaveText("Nothing in your other matters has that.");
  await dialog.getByRole("button", { name: "Close" }).click();
  // With no copy of the second matter in this browser, the server searches its saved copy
  const viaServer = await page.evaluate(async () => {
    for (const key of await idbKeyval.keys()) if (typeof key === "string" && key !== caseStorageKey && /:shared:-?\d+$/.test(key)) await idbKeyval.del(key);
    const local = (await otherMattersInBrowser()).length;
    const found = await searchOtherMatters("second case");
    return [local, found.unreached, found.searched, found.matters.map(m => [m.name, m.total])];
  });
  expect(viaServer).toEqual([0, false, 1, [["Second matter", 1]]]);
  // The agent has the same search, read-only
  const tool = await page.evaluate(async () => {
    const t = AgentTools.get("search_all_matters");
    const out = await t.run({ query: "second case" }, { fail: error => ({ result: { error } }) });
    return [t.edits, out.result.matters.map(m => [m.matter, m.matches[0].text]), out.step];
  });
  expect(tool).toEqual([false, [["Second matter", "Second case fact"]], 'Searched 1 other matter for "second case": found in 1']);
  // Picking a result opens that matter at the place; the search box (Ctrl K) offers the same search
  await page.keyboard.press("Control+k");
  await page.locator("#commandPalette input").fill("second case");
  await page.locator("#commandPaletteList li", { hasText: 'Search your other matters for "second case"' }).click();
  dialog = page.locator("dialog[open]");
  await switchBy(() => dialog.locator(".search-all-hit").first().click());
  await expect(page.locator("#caseAccessBanner")).toContainText("Case: Second matter");
  expect(await facts()).toEqual(["Second case fact"]);
  await expect(page.locator(".action-highlight").first()).toContainText("Second case fact");
  await page.locator("#caseAccessBanner").getByRole("button", { name: "My cases" }).click();
  dialog = page.locator("dialog[open]");
  await switchBy(() => dialog.locator(".case-access-list li", { hasText: "Hedgehog v. Badger" }).getByRole("button", { name: "Open" }).click());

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
