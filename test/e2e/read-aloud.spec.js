// Read aloud (#577): a draft is read one sentence at a time with a bar showing the sentence, where it is, and
// back / pause / speed / stop. The device's speech is replaced by a stub that records what is spoken.
const { test, expect, openApp } = require("./helpers");

test("a draft is read aloud sentence by sentence, with pause, back, speed and stop", async ({ page }) => {
  await page.addInitScript(() => {
    window.__spoken = [];
    window.__current = null;
    const fake = {
      speaking: false,
      getVoices: () => [],
      speak(u) { window.__spoken.push({ text: u.text, rate: u.rate }); window.__current = u; this.speaking = true; },
      cancel() { const u = window.__current; window.__current = null; this.speaking = false; if (u && u.onerror) u.onerror({ error: "canceled" }); },
      pause() {}, resume() {}
    };
    Object.defineProperty(window, "speechSynthesis", { value: fake, configurable: true });
    // Finish the sentence being spoken, as the device would
    window.__finish = () => { const u = window.__current; window.__current = null; fake.speaking = false; if (u && u.onend) u.onend({}); };
  });
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    createDraft("motion", "Motion to compel", "<p>Plaintiff moves to compel. See Smith v. Jones, 123 F.3d 456 (11th Cir. 1999).</p><p>Defendant did not answer Request No. 4. The court should order an answer.</p>");
  });
  await expect(page.locator("#pleadingModal")).toBeVisible();
  await page.locator("#draftReadAloudBtn").click();
  const bar = page.locator("#readAloudBar");
  await expect(bar).toBeVisible();
  await expect(bar.locator(".ra-pos")).toHaveText(/Sentence 1 of \d+/);
  const total = Number((await bar.locator(".ra-pos").textContent()).match(/of (\d+)/)[1]);
  expect(total).toBeGreaterThanOrEqual(4);
  const spoken = () => page.evaluate(() => window.__spoken.map(s => s.text));
  expect((await spoken())[0]).toMatch(/^MOTION TO COMPEL|^Plaintiff moves to compel\.|IN THE/i);

  // Through to "See Smith v. Jones, …" read as one sentence
  for (let i = 0; i < total && !(await spoken()).some(t => t.startsWith("See Smith")); i++) await page.evaluate(() => window.__finish());
  const said = (await spoken()).find(t => t.startsWith("See Smith"));
  expect(said).toBe("See Smith v. Jones, 123 F.3d 456 (11th Cir. 1999).");
  await expect(bar.locator(".ra-now")).toHaveText(said);
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });

  // Back reads the sentence before again; pause stops speaking and resume picks up the same sentence
  const before = (await spoken()).length;
  await bar.locator('[data-ra="back"]').click();
  expect((await spoken()).length).toBe(before + 1);
  await bar.locator('[data-ra="pause"]').click();
  await expect(bar.locator('[data-ra="pause"]')).toHaveText("Resume");
  expect(await page.evaluate(() => window.__current)).toBeNull();
  await bar.locator('[data-ra="pause"]').click();
  await expect(bar.locator('[data-ra="pause"]')).toHaveText("Pause");
  const again = await spoken();
  expect(again[again.length - 1]).toBe(again[again.length - 2]);

  // Speed goes up and the sentence restarts at it
  await bar.locator('[data-ra="speed"]').click();
  await expect(bar.locator('[data-ra="speed"]')).toHaveText("1.25×");
  expect(await page.evaluate(() => window.__spoken[window.__spoken.length - 1].rate)).toBe(1.25);

  // Stop hides the bar; Alt+Shift+R reads the open draft again, and again stops
  await bar.locator('[data-ra="stop"]').click();
  await expect(bar).toHaveCount(0);
  await page.locator("#pleadingTitle").click();
  await page.keyboard.press("Alt+Shift+R");
  await expect(page.locator("#readAloudBar")).toBeVisible();
  await page.keyboard.press("Alt+Shift+R");
  await expect(page.locator("#readAloudBar")).toHaveCount(0);

  // Reaching the end closes the bar
  await page.locator("#draftReadAloudBtn").click();
  for (let i = 0; i < 40 && await page.locator("#readAloudBar").count(); i++) await page.evaluate(() => window.__finish());
  await expect(page.locator("#readAloudBar")).toHaveCount(0);
});
