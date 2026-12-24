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
