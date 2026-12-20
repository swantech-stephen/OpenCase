// Mail and service (#1142): requests that came by certified mail, logged on the phone with a photo of the receipt,
// become a service-log entry with the photo as its proof, and the response deadline they start is offered for the
// calendar.
const { test, expect, openApp } = require("./helpers");

// A tiny PNG, standing in for a photo of the certified-mail receipt
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

test("Mail and service: certified mail logged on the phone becomes a service log entry and a deadline", async ({ page, browser }) => {
  await openApp(page);
  await page.evaluate(() => startEmptyCase());
  await page.locator("#phoneAppsBtn").click();
  const dlg = page.locator("dialog[open]").last();
  await dlg.locator(".pa-app-card[data-app='mail'] .pa-add").click();
  const shown = (await page.locator(".phone-qr-url").last().textContent()).trim();
  const url = new URL(new URL(shown).pathname, page.url()).href;

  const phoneCtx = await browser.newContext({ viewport: { width: 390, height: 800 } });
  const phone = await phoneCtx.newPage();
  await phone.goto(url);
  await expect(phone.locator(".ml-choice")).toHaveCount(2);
  await phone.locator(".ml-choice", { hasText: "I sent something" }).click();
  await expect(phone.locator("#mlWhoLabel")).toHaveText("Who it went to");
  await phone.locator(".ml-choice", { hasText: "Something came" }).click();
  await expect(phone.locator("#mlWhoLabel")).toHaveText("Who sent it");
  await phone.locator("#mlPick").setInputFiles({ name: "receipt.png", mimeType: "image/png", buffer: PNG });
  await expect(phone.locator("#mlCount")).toHaveText("1 photo attached ✓");
  await phone.locator("#mlKind").selectOption("interrogatories");
  await phone.locator("#mlTitle").fill("Defendant's First Interrogatories");
  await phone.locator("#mlParty").fill("Acme Corp");
  await phone.locator("#mlMethod").selectOption("certified");
  await phone.locator("#mlOn").fill("2026-03-03");
  await phone.locator("#mlTracking").fill("9407 1118 9876 5432 1012 34");
  if (process.env.ML_SHOT) await phone.screenshot({ path: process.env.ML_SHOT, fullPage: true });
  await phone.locator("#mlSave").click();
  await expect(phone.locator("#cpSent li")).toHaveCount(1);
  await expect(phone.locator("#cpSent li.is-waiting")).toHaveCount(0, { timeout: 15_000 });
  await expect(phone.locator("#mlTitle")).toHaveValue("");
  await phoneCtx.close();

  await page.evaluate(() => document.querySelectorAll("dialog[open]").forEach(d => d.close()));
  await page.locator("#phoneAppsBtn").click();
  const inbox = page.locator("dialog[open]").last();
  await expect(inbox.locator(".pa-item")).toHaveCount(1);
  await expect(inbox.locator(".pa-item")).toContainText("Came: Defendant's First Interrogatories from Acme Corp, certified mail, 2026-03-03 (tracking 9407111898765432101234)");
  await inbox.getByRole("button", { name: "Add to the service log" }).click();

  const ask = page.locator("dialog[open]").last();
  await expect(ask).toContainText("Respond to the interrogatories from Acme Corp: due Apr 6, 2026");
  await expect(ask).toContainText("by mail");
  if (process.env.ML_SHOT2) await ask.screenshot({ path: process.env.ML_SHOT2 });
  await ask.getByRole("button", { name: "Add to the calendar" }).click();

  await expect.poll(() => page.evaluate(() => (caseData.service || []).length)).toBe(1);
  const entry = await page.evaluate(() => caseData.service[0]);
  expect(entry).toMatchObject({ paper: "Defendant's First Interrogatories", kind: "interrogatories", party: "Acme Corp", direction: "on-us", method: "certified", on: "2026-03-03" });
  expect(entry.note).toContain("Tracking 9407111898765432101234.");
  const proof = await page.evaluate(id => CaseDocs.exhibits(caseData).find(x => x.uid === id)?.companionSource?.app, entry.proof);
  expect(proof).toBe("mail");
  await expect.poll(() => page.evaluate(() => (caseData.clerkCalendarEvents || []).filter(e => e.type === "Deadline").map(e => `${e.date} ${e.title}`))).toEqual(["2026-04-06 Deadline: Respond to the interrogatories from Acme Corp"]);
});
