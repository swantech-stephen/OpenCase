// Incident journal (#313): an entry written on the phone, with a photo, arrives in the case time-stamped and
// fingerprinted; editing it keeps the earlier version; it becomes a chronology fact citing the photo; the log prints
const { test, expect, openApp } = require("./helpers");

test("a journal entry from the phone, edited, filtered, added to the chronology and printed", async ({ page, browser }) => {
  await openApp(page);
  await page.evaluate(() => startEmptyCase());
  await page.evaluate(() => { openPhoneUpload(); });
  const dialog = page.locator("dialog[open]");
  const shown = (await dialog.locator(".phone-qr-url").textContent()).trim();
  const url = new URL(new URL(shown).pathname, page.url()).href;

  const phoneCtx = await browser.newContext({ viewport: { width: 390, height: 800 } });
  const phone = await phoneCtx.newPage();
  await phone.goto(url);
  await phone.getByText("Write a journal entry").click();
  const form = phone.locator("#phoneJournalForm");
  await form.locator("textarea[name=text]").fill("He came to the door and shouted at me.");
  await form.locator("input[name=at]").fill("2026-03-01T20:15");
  await form.locator("input[name=where]").fill("Front door");
  await form.locator("input[name=who]").fill("Bob Ray, Ann Lee");
  const jpeg = Buffer.from((await page.evaluate(() => {
    const c = document.createElement("canvas"); c.width = 40; c.height = 30;
    const g = c.getContext("2d"); g.fillStyle = "#36c"; g.fillRect(0, 0, 40, 30);
    return c.toDataURL("image/jpeg");
  })).split(",")[1], "base64");
  await phone.setInputFiles("#phoneJournalFiles", [{ name: "door.jpg", mimeType: "image/jpeg", buffer: jpeg }]);
  await expect(phone.locator("#phoneJournalAttached li")).toContainText("Sent ✓");
  await form.getByRole("button", { name: "Save entry" }).click();
  await expect(phone.locator("#phoneSent li").first()).toContainText("Saved ✓");

  await page.waitForFunction(() => (caseData.journal || []).length === 1, null, { timeout: 20_000 });
  await expect(dialog.locator(".phone-qr-status")).toContainText("Added 1 journal entry and 1 file");
  const entry = await page.evaluate(() => caseData.journal[0]);
  expect(entry).toMatchObject({ id: "J1", at: "2026-03-01T20:15", where: "Front door", who: ["Bob Ray", "Ann Lee"], source: "phone" });
  expect(entry.sha256).toMatch(/^[0-9a-f]{64}$/);
  expect(entry.exhibits).toHaveLength(1);
  expect(await page.evaluate(uid => journalExhibitLabel(uid), entry.exhibits[0])).toBe("Exhibit 1");
  await dialog.getByRole("button", { name: "Close" }).click();
  await phoneCtx.close();

  // A second entry written on the computer
  await page.evaluate(() => { openIncidentJournal(); });
  const j = page.locator("dialog[open] .ij");
  await expect(j.locator(".ij-entry")).toHaveCount(1);
  await expect(j.locator(".ij-badge").first()).toHaveText("Unchanged");
  await j.locator(".ij-new summary").click();
  await j.locator(".ij-new textarea[name=text]").fill("Missed the exchange at the school.");
  await j.locator(".ij-new input[name=at]").fill("2026-02-10T15:00");
  await j.locator(".ij-new").getByRole("button", { name: "Add entry" }).click();
  await expect(j.locator(".ij-entry")).toHaveCount(2);

  // Editing keeps the earlier version and shows it was edited
  await j.locator(".ij-entry[data-id=J1] .ij-edit").click();
  await j.locator(".ij-entry textarea[name=text]").fill("He came to the door and shouted at me for ten minutes.");
  await j.getByRole("button", { name: "Save changes" }).click();
  await expect(j.locator(".ij-entry[data-id=J1] .ij-badge.ij-edited")).toHaveText("Edited");
  expect(await page.evaluate(() => caseData.journal[0].history[0].before.text)).toBe("He came to the door and shouted at me.");

  // Filter by person
  await j.locator(".ij-filters input[name=person]").fill("bob");
  await j.locator(".ij-filters input[name=person]").dispatchEvent("change");
  await expect(j.locator(".ij-entry")).toHaveCount(1);

  // To the chronology, citing the photo
  await j.locator(".ij-entry[data-id=J1] .ij-chron").click();
  await expect(j.locator(".ij-entry[data-id=J1]")).toContainText("In the chronology");
  const ev = await page.evaluate(() => caseData.timeline[caseData.timeline.length - 1]);
  expect(ev.date).toBe("2026-03-01");
  expect(ev.event).toContain("#[Exhibit 1]");
  expect(ev.event).toContain("[Journal J1");

  // The printable log
  const [log] = await Promise.all([page.waitForEvent("popup"), j.locator(".ij-print").click()]);
  await expect(log.locator("table.journal-log tbody tr")).toHaveCount(1);
  await expect(log.locator("body")).toContainText("involving bob");
  await expect(log.locator("body")).toContainText("Edited:");
});
