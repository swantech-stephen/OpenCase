// Walkthrough (#1174): a move-out walkthrough on the phone, one room at a time; accepted rooms join one walkthrough with
// each photo as evidence; with a move-in typed by hand, the comparison draft lists what changed.
const { test, expect, openApp } = require("./helpers");

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const PNG2 = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");

test("Walkthrough: rooms from the phone build a move-out record and the comparison", async ({ page, browser }) => {
  await openApp(page);
  await page.evaluate(() => {
    startEmptyCase();
    const w = Walkthrough.start(caseData, { kind: "move-in", on: "2025-06-01", address: "12 Oak St" }).walk;
    Walkthrough.setItem(caseData, w.id, "Kitchen", "Walls", { status: "ok" });
    Walkthrough.setItem(caseData, w.id, "Kitchen", "Counters", { status: "ok" });
    saveCaseState();
  });
  await page.locator("#phoneAppsBtn").click();
  await page.locator("dialog[open]").last().locator(".pa-app-card[data-app='walkthrough'] .pa-add").click();
  const shown = (await page.locator(".phone-qr-url").last().textContent()).trim();
  const url = new URL(new URL(shown).pathname, page.url()).href;

  const phoneCtx = await browser.newContext({ viewport: { width: 390, height: 800 } });
  const phone = await phoneCtx.newPage();
  await phone.goto(url);
  await phone.locator("#wkStart").click();
  await expect(phone.locator("#wkError")).toContainText("move-in or a move-out");
  await phone.locator(".ex-choice", { hasText: "Move-out" }).click();
  await phone.locator("#wkOn").fill("2026-05-31");
  await phone.locator("#wkAddr").fill("12 Oak St");
  await phone.locator("#wkStart").click();
  await phone.locator(".wk-room", { hasText: "Kitchen" }).click();
  const walls = phone.locator(".wk-items li", { hasText: "Walls" });
  await walls.locator(".wk-damaged").click();
  await walls.locator(".wk-note").fill("Hole by the door");
  await walls.locator(".wk-cam input").setInputFiles({ name: "walls.png", mimeType: "image/png", buffer: PNG });
  await expect(walls.locator(".wk-n")).toHaveText("1 ✓");
  const counters = phone.locator(".wk-items li", { hasText: "Counters" });
  await counters.locator(".wk-damaged").click();
  await counters.locator(".wk-cam input").setInputFiles({ name: "counter.png", mimeType: "image/png", buffer: PNG2 });
  await phone.locator(".wk-items li", { hasText: "Floors" }).locator(".wk-ok").click();
  if (process.env.WK_SHOT) await phone.screenshot({ path: process.env.WK_SHOT });
  await phone.locator("#wkSave").click();
  await expect(phone.locator(".wk-room", { hasText: "Kitchen" })).toHaveClass(/is-done/);
  // A second room; then the page is reloaded and the walkthrough is still going
  await phone.locator(".wk-room", { hasText: "Bathroom" }).click();
  await phone.locator(".wk-items li", { hasText: "Toilet" }).locator(".wk-ok").click();
  await phone.locator("#wkSave").click();
  await expect(phone.locator("#cpSent li.is-waiting")).toHaveCount(0, { timeout: 15_000 });
  await expect(phone.locator(".wk-room", { hasText: "Bathroom" })).toHaveClass(/is-done/);
  await expect(phone.locator("#cpSent li.is-waiting")).toHaveCount(0, { timeout: 15_000 });
  await phone.reload();
  await expect(phone.locator(".wk-finish")).toHaveText("Finish (2 rooms sent)");
  await phoneCtx.close();

  await page.evaluate(() => document.querySelectorAll("dialog[open]").forEach(d => d.close()));
  await page.locator("#phoneAppsBtn").click();
  const inbox = page.locator("dialog[open]").last();
  await expect(inbox.locator(".pa-item")).toHaveCount(2);
  await expect(inbox.locator(".pa-item").filter({ hasText: "Kitchen" })).toContainText("Kitchen (move-out, 2026-05-31, 12 Oak St): 3 checked, 2 not OK (Walls damaged; Counters damaged), 2 photos");
  if (process.env.WK_SHOT2) await inbox.screenshot({ path: process.env.WK_SHOT2 });
  for (let i = 0; i < 2; i++) { await inbox.getByRole("button", { name: "Add to the walkthrough" }).first().click(); await page.waitForTimeout(300); }
  await expect.poll(() => page.evaluate(() => Walkthrough.list(caseData).length)).toBe(2);
  const out = await page.evaluate(() => { const w = Walkthrough.list(caseData)[1]; return { w, labels: w.rooms[0].items.map(x => x.photos.map(journalExhibitLabel)), descs: CaseDocs.exhibits(caseData).map(x => x.userDescription) }; });
  expect(out.w).toMatchObject({ kind: "move-out", on: "2026-05-31", address: "12 Oak St", source: "phone" });
  expect(out.w.rooms.map(r => r.name).sort()).toEqual(["Bathroom", "Kitchen"]);
  expect(out.labels.filter(l => l.length).length).toBe(2);
  expect(out.descs.join("|")).toContain("Move-out walkthrough, 2026-05-31, 12 Oak St: Kitchen, Walls (Damaged): Hole by the door.");

  await page.evaluate(() => { document.querySelectorAll("dialog[open]").forEach(d => d.close()); openWalkthrough(); });
  const dlg = page.locator("dialog[open]").last();
  await expect(dlg.locator(".wk-changed")).toContainText("2 items have problems at move-out that weren't noted at move-in: Kitchen walls, Kitchen counters");
  if (process.env.WK_SHOT3) await dlg.screenshot({ path: process.env.WK_SHOT3 });
  await dlg.locator("[data-wk-draft='compare']").click();
  await expect.poll(() => page.evaluate(() => (caseData.drafts[0] || {}).title)).toBe("Move-in and move-out compared, 12 Oak St");
  const html = await page.evaluate(() => caseData.drafts[0].html || caseData.drafts[0].content || "");
  expect(html).toContain("Damaged: Hole by the door (");
});
