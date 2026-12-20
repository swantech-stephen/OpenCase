// Answers (#1234): the questions only the person can answer go to the phone, are answered there with no signal,
// and accepting an answer saves it as the answer (and on My statements); a skipped one stays open.
const { test, expect, openApp } = require("./helpers");

test("Answers: two questions to the phone, one answered offline, one skipped, accepted in the workspace", async ({ page, browser }) => {
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    askUser({ text: "Did you ever get a copy of the lease renewal?", about: "Lease", choices: ["Yes", "No"] });
    askUser({ text: "What day did the landlord change the locks?", about: "Lockout" });
  });

  await page.locator("#phoneAppsBtn").click();
  const apps = page.locator("dialog[open]").last();
  await apps.locator(".pa-app-card[data-app='answers'] .pa-add").click();
  const shown = (await apps.locator(".pa-app-card[data-app='answers'] .phone-qr-url").textContent()).trim();
  const url = new URL(new URL(shown).pathname, page.url()).href;
  await page.evaluate(() => document.querySelectorAll("dialog[open]").forEach(d => d.close()));

  const phoneCtx = await browser.newContext({ viewport: { width: 390, height: 800 } });
  const phone = await phoneCtx.newPage();
  await phone.goto(url);
  await expect(phone.locator(".an-text")).toHaveText("Did you ever get a copy of the lease renewal?");
  await phone.waitForFunction(() => navigator.serviceWorker.ready.then(() => true));
  await phone.reload();
  await phone.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 15_000 });

  // A third question asked after the phone was set up reaches it too
  await page.evaluate(() => askUser({ text: "Did you pay March rent in cash or by check?", choices: ["Cash", "Check"] }));
  await expect.poll(async () => (await (await page.request.get(`/api/a/${new URL(url).pathname.split("/")[3]}/ping`)).json()).config.questions.length).toBe(3);
  await phone.reload();
  await expect(phone.locator(".an-count")).toContainText("1 of 3");

  // No signal: the questions are on the phone
  await phoneCtx.setOffline(true);
  await phone.reload();
  await expect(phone.locator(".an-count")).toContainText("1 of 3");
  await phone.getByRole("button", { name: "No", exact: true }).click();
  await phone.locator("#anText").fill("No. I asked for it twice and never got it.");
  if (process.env.SHOT) await phone.screenshot({ path: process.env.SHOT });
  await phone.getByRole("button", { name: "Send answer" }).click();
  await expect(phone.locator(".an-text")).toHaveText("What day did the landlord change the locks?");
  await phone.getByRole("button", { name: "Skip for now" }).click();
  await phone.getByRole("button", { name: "Check", exact: true }).click();
  await phone.getByRole("button", { name: "Send answer" }).click();
  await expect(phone.locator(".an-text")).toHaveText("What day did the landlord change the locks?");
  await expect(phone.locator("#cpSent li.is-waiting")).toHaveCount(2);
  await phoneCtx.setOffline(false);
  await phone.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(phone.locator("#cpSent li.is-waiting")).toHaveCount(0, { timeout: 15_000 });
  await phoneCtx.close();

  // Nothing changed until accepted; the rent question is answered on the computer meanwhile, so its phone answer is refused
  expect(await page.evaluate(() => UserQuestions.counts(caseData).open)).toBe(3);
  await page.evaluate(() => answerUserQuestion("Q3", "Check", { resume: false }));
  await page.locator("#phoneAppsBtn").click();
  const inbox = page.locator("dialog[open]").last();
  await expect(inbox.locator(".pa-item")).toHaveCount(2);
  await inbox.locator(".pa-item", { hasText: "lease renewal" }).getByRole("button", { name: "Save the answer" }).click();
  await expect(inbox.locator(".pa-item")).toHaveCount(1);
  await inbox.locator(".pa-item", { hasText: "March rent" }).getByRole("button", { name: "Save the answer" }).click();
  await expect(page.locator(".toast, .notify, [role='alert'], [role='status']").filter({ hasText: "already answered" }).first()).toBeVisible();
  const out = await page.evaluate(() => ({ q: UserQuestions.get(caseData, "Q1"), open: UserQuestions.open(caseData).map(q => q.id), said: Testimony.all(caseData).find(s => /Q1/.test(s.ref || "")) }));
  expect(out.q).toMatchObject({ status: "answered", answer: "No. I asked for it twice and never got it." });
  expect(out.open).toEqual(["Q2"]);
  expect(out.said.ref).toBe("Answer to Q1 (on the phone)");
});
