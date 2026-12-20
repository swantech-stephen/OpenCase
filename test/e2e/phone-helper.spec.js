// Helper link (#1141): someone helping gets their own link to an app; what they send is marked with their name,
// and their phone says plainly that they can't see the case.
const { test, expect, openApp } = require("./helpers");

test("Helper link: a helper's shared text arrives marked as theirs", async ({ page, browser }) => {
  await openApp(page);
  await page.evaluate(() => startEmptyCase());
  await page.locator("#phoneAppsBtn").click();
  const dlg = page.locator("dialog[open]").last();
  const card = dlg.locator(".pa-app-card[data-app='share']");
  await card.locator(".pa-helper summary").click();
  await card.getByRole("button", { name: "Add to their phone" }).click();
  await expect(card.locator(".pa-helper-name")).toBeFocused();   // a name is needed first
  await card.locator(".pa-helper-name").fill("Mom");
  if (process.env.HL_SHOT2) await card.screenshot({ path: process.env.HL_SHOT2 });
  await card.getByRole("button", { name: "Add to their phone" }).click();
  const shown = (await page.locator(".phone-qr-url").last().textContent()).trim();
  const url = new URL(new URL(shown).pathname, page.url()).href;
  await expect(card.locator(".pa-phones li")).toContainText("Mom's phone");

  const phoneCtx = await browser.newContext({ viewport: { width: 390, height: 800 } });
  const phone = await phoneCtx.newPage();
  await phone.goto(url);
  await expect(phone.locator("#cpHelper")).toContainText("You're helping as Mom");
  await expect(phone.locator("#cpHelper")).toContainText("you can't see their case");
  await phone.locator("#shText").fill("The notice taped to the door said Friday.");
  await phone.locator("#shNote").fill("Saw it this morning");
  if (process.env.HL_SHOT) await phone.screenshot({ path: process.env.HL_SHOT });
  await phone.locator("#shSave").click();
  await expect(phone.locator("#cpSent li.is-waiting")).toHaveCount(0, { timeout: 15_000 });
  await expect(phone.locator("#cpSent li")).toHaveCount(1);
  await phoneCtx.close();

  await page.evaluate(() => document.querySelectorAll("dialog[open]").forEach(d => d.close()));
  await page.locator("#phoneAppsBtn").click();
  const inbox = page.locator("dialog[open]").last();
  await expect(inbox.locator(".pa-item .pa-helper-tag")).toHaveText("from Mom");
  await inbox.locator(".pa-accept").click();
  await expect.poll(() => page.evaluate(() => CaseDocs.exhibits(caseData).length)).toBe(1);
  const ex = await page.evaluate(() => CaseDocs.exhibits(caseData)[0]);
  expect(ex.companionSource.helper).toBe("Mom");
  expect(ex.userDescription).toContain("Added by Mom, who is helping.");
});
