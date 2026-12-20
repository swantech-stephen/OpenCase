// Repairs (#1180): a problem, its report and a visit logged on the phone go to Tenant repairs, with days open; a
// problem typed in SuperSuit reaches the phone through the app's settings.
const { test, expect, openApp } = require("./helpers");

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

test("Repairs: problem, report and visit from the phone land in Tenant repairs", async ({ page, browser }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); TenantRepairs.addProblem(caseData, { room: "Hall", what: "Front door lock broken", severity: "urgent" }); saveCaseState(); });
  await page.locator("#phoneAppsBtn").click();
  await page.locator("dialog[open]").last().locator(".pa-app-card[data-app='repairs'] .pa-add").click();
  const shown = (await page.locator(".phone-qr-url").last().textContent()).trim();
  const url = new URL(new URL(shown).pathname, page.url()).href;

  const phoneCtx = await browser.newContext({ viewport: { width: 390, height: 800 } });
  const phone = await phoneCtx.newPage();
  await phone.goto(url);
  await expect(phone.locator(".rp-item")).toHaveCount(1);
  await expect(phone.locator(".rp-item")).toContainText("Hall: Front door lock broken");

  // A new problem with a photo
  await phone.locator("#rpAdd").click();
  await phone.locator("#rpSave").click();
  await expect(phone.locator("#rpError")).toContainText("Say what's wrong");
  await phone.locator("#rpRoom").fill("Bathroom");
  await phone.locator("#rpWhat").fill("Leak under the sink");
  await phone.locator("#rpSince").fill("2026-02-20");
  await phone.locator("#rpPicks .ex-choice", { hasText: "Serious" }).click();
  await phone.locator("#rpShot").setInputFiles({ name: "leak.png", mimeType: "image/png", buffer: PNG });
  await expect(phone.locator("#rpCount")).toHaveText("1 photo attached ✓");
  if (process.env.RP_SHOT) await phone.screenshot({ path: process.env.RP_SHOT, fullPage: true });
  await phone.locator("#rpSave").click();
  await expect(phone.locator(".rp-item")).toHaveCount(2);

  // Reported it, then a visit
  await phone.locator(".rp-item", { hasText: "Leak under the sink" }).getByRole("button", { name: "I reported it" }).click();
  await phone.locator("#rpOn").fill("2026-03-01");
  await phone.locator("#rpPicks .ex-choice", { hasText: "Online portal" }).click();
  await phone.locator("#rpSave").click();
  await phone.locator(".rp-item", { hasText: "Leak under the sink" }).getByRole("button", { name: "Check on it" }).click();
  await phone.locator("#rpOn").fill("2026-03-08");
  await phone.locator("#rpNote").fill("Plumber looked, didn't fix it");
  if (process.env.RP_SHOT3) await phone.screenshot({ path: process.env.RP_SHOT3, fullPage: true });
  await phone.locator("#rpSave").click();
  await expect(phone.locator("#cpSent li")).toHaveCount(3);
  await expect(phone.locator("#cpSent li.is-waiting")).toHaveCount(0, { timeout: 15_000 });
  if (process.env.RP_SHOT4) await phone.screenshot({ path: process.env.RP_SHOT4, fullPage: true });
  await phoneCtx.close();

  await page.evaluate(() => document.querySelectorAll("dialog[open]").forEach(d => d.close()));
  await page.locator("#phoneAppsBtn").click();
  const inbox = page.locator("dialog[open]").last();
  await expect(inbox.locator(".pa-item")).toHaveCount(3);
  await expect(inbox).toContainText("New problem: Bathroom: Leak under the sink (serious), since 2026-02-20");
  await expect(inbox).toContainText("Reported Bathroom: Leak under the sink on 2026-03-01 (online portal)");
  await expect(inbox).toContainText("2026-03-08: Bathroom: Leak under the sink still broken");
  // The visit before the problem: it says to add the problem first
  await inbox.locator(".pa-item", { hasText: "still broken" }).getByRole("button", { name: "Add to Tenant repairs" }).click();
  await expect(page.locator(".notification, .toast, [role=alert]").filter({ hasText: "Add the problem first" }).first()).toBeVisible();
  await inbox.locator(".pa-item", { hasText: "New problem" }).getByRole("button", { name: "Add to Tenant repairs" }).click();
  await expect.poll(() => page.evaluate(() => TenantRepairs.read(caseData).problems.length)).toBe(2);
  await inbox.locator(".pa-item", { hasText: "Reported" }).getByRole("button", { name: "Add to Tenant repairs" }).click();
  await expect.poll(() => page.evaluate(() => TenantRepairs.read(caseData).requests.length)).toBe(1);
  await inbox.locator(".pa-item", { hasText: "still broken" }).getByRole("button", { name: "Add to Tenant repairs" }).click();
  await expect.poll(() => page.evaluate(() => TenantRepairs.findProblem(caseData, "P2").visits.length)).toBe(1);
  const p = await page.evaluate(() => TenantRepairs.findProblem(caseData, "P2"));
  expect(p).toMatchObject({ room: "Bathroom", what: "Leak under the sink", severity: "serious", startedOn: "2026-02-20", source: "phone" });
  expect(p.exhibitIds).toHaveLength(1);
  expect(p.visits[0]).toMatchObject({ on: "2026-03-08", result: "still", note: "Plumber looked, didn't fix it", source: "phone" });
  expect(await page.evaluate(() => TenantRepairs.read(caseData).requests[0])).toMatchObject({ on: "2026-03-01", how: "portal", problemIds: ["P2"], source: "phone" });

  await page.evaluate(() => { document.querySelectorAll("dialog[open]").forEach(d => d.close()); openTenantRepairs(); });
  const dlg = page.locator("dialog[open]").last();
  await expect(dlg.locator(".tr-days").first()).toBeVisible();
  await expect(dlg.locator(".tr-visit")).toContainText("Still broken · Plumber looked, didn't fix it");
  await expect(dlg.locator(".tr-visit .tr-phone")).toHaveText("phone");
  // A visit logged here
  const row = dlg.locator('[data-tr-visit-row="P2"]');
  await row.locator('[name="on"]').fill("2026-03-12");
  await row.locator('[name="result"]').selectOption("fixed");
  await dlg.locator('[data-tr-visit="P2"]').click();
  await expect.poll(() => page.evaluate(() => TenantRepairs.findProblem(caseData, "P2").fixedOn)).toBe("2026-03-12");
  await expect(dlg.locator(".tr-days").filter({ hasText: "Took 11 days since it was reported (2026-03-01)" })).toBeVisible();
  if (process.env.RP_SHOT2) await dlg.screenshot({ path: process.env.RP_SHOT2 });
});
