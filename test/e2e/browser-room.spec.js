// This browser's room for the case (#1342): a save that fails is explained once, the chip opens the ways out,
// saving again clears it, the browser is asked to keep its storage, and a nearly full browser is warned about.
const { test, expect, openApp } = require("./helpers");

const addFact = (page, text) => page.evaluate(text => { caseData.timeline.push({ date: "2026-03-02", servedBy: "PLAINTIFF", event: text }); saveCaseState(); }, text);

// The failed saves these tests force are logged to the console as errors; anything else still fails the test
const expected = errors => { const rest = errors.filter(e => !/Failed to save case locally/.test(e)); errors.length = 0; errors.push(...rest); };

test("a save that fails for lack of room is explained, with a backup one press away", async ({ page, errors }) => {
  await openApp(page);
  // The browser is asked to keep this site's storage once the case has something in it
  await page.evaluate(() => {
    window.zzAsked = 0;
    navigator.storage.persisted = async () => false;
    navigator.storage.persist = async () => { window.zzAsked++; return true; };
    navigator.storage.estimate = async () => ({ usage: 300 * 1048576, quota: 2048 * 1048576 });
  });
  await addFact(page, "Acme Grain Co. kept the deposit.");
  await expect.poll(() => page.evaluate(() => window.zzAsked)).toBe(1);
  const chip = page.locator("#saveStatus");
  await expect(chip).toHaveText(/Saved in this browser/);
  await expect(chip).toHaveAttribute("title", /Where this case is saved\. Press for details\. This browser is holding 300 MB for SuperSuit and allows about 2 GB/);
  await addFact(page, "Harriet Hollis asked for it back.");
  await page.waitForTimeout(600);
  expect(await page.evaluate(() => window.zzAsked)).toBe(1);   // asked once, not on every save

  // All is well: the chip opens a plain account of where the case is
  await chip.click();
  const dlg = page.locator("dialog[open]").last();
  await expect(dlg.locator(".app-dialog-title")).toHaveText("Where this case is saved");
  await expect(dlg).toContainText("This case is saved in this browser as you work.");
  await expect(dlg).toContainText("about 1.7 GB is left");
  await expect(dlg.locator(".br-kept")).toContainText("hasn't agreed to keep this");
  await expect(dlg).toContainText("There is no cloud copy on this server yet.");
  await expect(dlg.locator("[data-br-way]")).toHaveText(["Download full backup", "Save to cloud", "Clear earlier versions"]);
  await dlg.getByRole("button", { name: "Close" }).click();

  // The browser fills up: every write is refused
  await page.evaluate(() => {
    window.zzSet = idbKeyval.set; window.zzSetMany = idbKeyval.setMany;
    const full = async () => { throw new DOMException("The quota has been exceeded.", "QuotaExceededError"); };
    idbKeyval.set = full; idbKeyval.setMany = full;
    navigator.storage.estimate = async () => ({ usage: 2047.8 * 1048576, quota: 2048 * 1048576 });
  });
  await addFact(page, "Acme Grain Co. refused.");
  await expect(chip).toHaveText("Not saved in this browser");
  const toasts = page.locator(".toast.toast-error");
  await expect(toasts).toHaveCount(1);
  await expect(toasts.first()).toContainText("Not saved: this browser is out of room for the case.");
  await expect(chip).toHaveAttribute("title", "This browser is out of room for the case. Press for what to do.");
  // More typing fails the same way; it is said once
  await addFact(page, "A fourth fact.");
  await addFact(page, "A fifth fact.");
  await page.waitForTimeout(900);
  await expect(chip).toHaveText("Not saved in this browser");
  expect(await page.locator(".toast").filter({ hasText: "out of room" }).count()).toBe(1);

  await chip.click();
  await expect(dlg.locator(".br-problem")).toHaveText("This browser is out of room for the case.");
  await expect(dlg).toContainText("Your work is still here in this tab.");
  await expect(dlg).toContainText("would be lost if this tab closes or reloads");
  await expect(dlg).toContainText("so almost none is left");
  await expect(dlg.locator(".br-meter.is-low")).toBeVisible();
  await expect(dlg.locator("[data-br-way]")).toHaveText(["Download full backup", "Save to cloud", "Clear earlier versions", "Try saving again"]);
  await expect(dlg.locator(".br-kept")).toHaveCount(0);
  if (process.env.SHOT) await dlg.screenshot({ path: process.env.SHOT });

  // Still full: trying again says so
  await dlg.getByRole("button", { name: "Try saving again" }).click();
  await expect(dlg.locator(".br-said")).toHaveText("Still not saved. Keep a copy with one of the buttons above.");
  // The backup holds all five facts, though the browser couldn't save them
  const [download] = await Promise.all([page.waitForEvent("download"), dlg.getByRole("button", { name: "Download full backup" }).click()]);
  expect(download.suggestedFilename()).toMatch(/\.zip$/);
  const zip = require("fs").readFileSync(await download.path());
  const facts = await page.evaluate(bytes => JSON.parse(fflate.strFromU8(fflate.unzipSync(new Uint8Array(bytes))[CaseBackup.CASE_FILE])).timeline.length, [...zip]);
  expect(facts).toBe(5);
  // So does the cloud copy
  await dlg.getByRole("button", { name: "Save to cloud" }).click();
  await expect(dlg.locator(".br-cloud")).toContainText("The cloud copy on this server matches");

  // Clearing the earlier versions frees room: the case is saved straight away, and Undo has nothing left
  const kept = await page.evaluate(async () => [caseHistory.entries.length, (await idbKeyval.keys()).filter(k => String(k).includes("opencase-history:")).length]);
  expect(kept[0]).toBeGreaterThan(0);
  expect(kept[1]).toBe(kept[0]);
  await page.evaluate(() => { idbKeyval.set = window.zzSet; idbKeyval.setMany = window.zzSetMany; navigator.storage.estimate = async () => ({ usage: 200 * 1048576, quota: 2048 * 1048576 }); });
  await dlg.getByRole("button", { name: "Clear earlier versions" }).click();
  await page.locator("dialog[open]").last().getByRole("button", { name: "Clear them" }).click();
  await expect(dlg.locator(".br-said")).toHaveText(`Cleared ${kept[0]} earlier version${kept[0] === 1 ? "" : "s"}. The case is saved in this browser.`);
  expect(await page.evaluate(async () => [caseHistory.entries.length, (await idbKeyval.keys()).filter(k => String(k).includes("opencase-history:")).length])).toEqual([0, 0]);
  await expect(dlg.getByRole("button", { name: "Clear earlier versions" })).toHaveCount(0);
  await expect(dlg.locator(".br-problem")).toHaveCount(0);
  await expect(page.locator(".toast").filter({ hasText: "Saving in this browser works again." })).toHaveCount(1);
  await dlg.getByRole("button", { name: "Close" }).click();
  await expect(chip).toHaveText(/Saved to cloud/);
  await page.reload();
  await page.waitForFunction(() => window.caseStateLoaded === true);
  expect(await page.evaluate(() => caseData.timeline.length)).toBe(5);
  expected(errors);
});

test("a browser that is nearly full is warned about once, before anything is lost", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { navigator.storage.estimate = async () => ({ usage: 1960 * 1048576, quota: 2000 * 1048576 }); });
  await addFact(page, "Acme Grain Co. kept the deposit.");
  const warn = page.locator(".toast").filter({ hasText: "nearly out of room for the case (about 40 MB left of 2 GB)" });
  await expect(warn).toHaveCount(1);
  await addFact(page, "Another fact.");
  await page.waitForTimeout(900);
  await expect(page.locator("#saveStatus")).toHaveText(/Saved in this browser/);
  expect(await page.evaluate(() => [window.browserRoomWarned, window.caseSaveProblem])).toEqual([true, null]);
  await page.locator("#saveStatus").click();
  await expect(page.locator("dialog[open] .br-meter.is-low")).toBeVisible();
});

test("a save that fails for another reason gives that reason, and the phone layout keeps the buttons usable", async ({ page, errors }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await openApp(page);
  await page.evaluate(() => { window.zzSet = idbKeyval.set; idbKeyval.set = async () => { throw new Error("The database connection is closing."); }; });
  await addFact(page, "Acme Grain Co. kept the deposit.");
  await expect(page.locator(".toast.toast-error").first()).toHaveText('Not saved in this browser. Press "Not saved in this browser" at the top for what to do.');
  await page.evaluate(() => { document.querySelectorAll(".toast").forEach(t => t.remove()); openBrowserRoom(); });
  const dlg = page.locator("dialog[open]").last();
  await expect(dlg.locator(".br-problem")).toHaveText("The case isn't being saved in this browser.");
  await expect(dlg).toContainText("(The database connection is closing.)");
  await expect(dlg).toContainText("Keep a copy now, then try saving again.");
  for (const b of await dlg.locator("[data-br-way]").all()) expect((await b.boundingBox()).height).toBeGreaterThanOrEqual(36);
  expect(await dlg.evaluate(d => d.scrollWidth <= d.clientWidth + 1)).toBe(true);
  if (process.env.SHOT2) await dlg.screenshot({ path: process.env.SHOT2 });
  expected(errors);
});
