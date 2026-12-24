// What happened, written in any window, is a Testify note too (#1428): added once, changed when the box changes,
// and the window still keeps its own copy. Other boxes make no note.
const { test, expect, openApp } = require("./helpers");

test("a What happened box in a window becomes one Testify note, and writing in it again changes that note", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); normalizeCaseData(); saveCaseState(); renderAll(); setPack("disputes", true); openDogBite(); });
  const dialog = page.locator("dialog.app-dialog", { hasText: "Bitten by a dog" });
  const box = dialog.getByLabel("What happened");
  await box.fill("The dog ran off its leash and bit my left calf.");
  await box.blur();
  await expect(page.getByText("Kept in Testify too (T1)")).toBeVisible();
  let notes = await page.evaluate(() => caseData.testify.map(n => ({ text: n.text, ref: n.ref, from: n.from, hashed: /^[0-9a-f]{64}$/.test(n.sha256 || "") })));
  expect(notes).toEqual([{ text: "The dog ran off its leash and bit my left calf.", ref: "Bitten by a dog: What happened", from: "window", hashed: true }]);

  // Another box in the same window is not an account of what happened
  await dialog.getByLabel("Witnesses").fill("My neighbor Sam saw all of it from his porch.");
  await dialog.getByLabel("Witnesses").blur();
  // Writing more in the box changes the same note, and Testify keeps what it said before
  await dialog.getByLabel("What happened").fill("The dog ran off its leash and bit my left calf. The owner watched.");
  await dialog.getByLabel("What happened").blur();
  await expect.poll(() => page.evaluate(() => caseData.testify[0].text)).toContain("The owner watched.");
  notes = await page.evaluate(() => ({ count: caseData.testify.length, before: caseData.testify[0].history.map(h => h.before.text), statements: Testimony.all(caseData).map(s => s.text) }));
  expect(notes).toEqual({ count: 1, before: ["The dog ran off its leash and bit my left calf."], statements: ["The dog ran off its leash and bit my left calf. The owner watched."] });
});

test("a dated row added from a one-line What happened box is a Testify note of its own, dated that day", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); normalizeCaseData(); saveCaseState(); renderAll(); setPack("disputes", true); openLandlordEntry(); });
  const dialog = page.locator("dialog.app-dialog:has(.lne-add)");
  const add = async (day, what) => {
    await dialog.locator("#lneDate").fill(day);
    await dialog.locator("#lneWhat").fill(what);
    await dialog.locator('[data-lne-act="entry"]').click();
  };
  await add("2026-03-02", "He walked in while I was asleep and left the door open.");
  await expect(page.getByText("Kept in Testify too (T1)")).toBeVisible();
  await add("2026-03-09", "He came in again with a contractor, no notice at all.");
  await expect.poll(() => page.evaluate(() => (caseData.testify || []).length)).toBe(2);
  // A row with nothing written about it makes no note, and neither does the window refusing the row
  await dialog.locator("#lneWhat").fill("No date on this one, so the window may not take it.");
  await dialog.locator('[data-lne-act="entry"]').click();
  await page.waitForTimeout(300);
  const out = await page.evaluate(() => ({ notes: caseData.testify.map(n => [n.text, n.at, n.from, /What happened$/.test(n.ref)]), rows: (caseData.landlordEntry || caseData.landlord_entry || {}).entries?.length }));
  expect(out.notes.slice(0, 2)).toEqual([["He walked in while I was asleep and left the door open.", "2026-03-02", "window-row", true], ["He came in again with a contractor, no notice at all.", "2026-03-09", "window-row", true]]);
  expect(out.notes.length).toBe(out.rows === 3 ? 3 : 2);
});
