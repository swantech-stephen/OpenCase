// Court day (#1138): a hearing sent to the phone works with no signal (checklist, outline, exhibit pages, objections),
// and a note taken there with the next court date goes back to the case when there's signal again.
const { test, expect, openApp } = require("./helpers");

test("Court day: the hearing works on the phone with no signal and a note with the next date comes back", async ({ page, browser }) => {
  await openApp(page);
  const day = await page.evaluate(async () => {
    startEmptyCase();
    const d = new Date(Date.now() + 5 * 864e5);
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    caseData.clerkCalendarEvents = [{ type: "Hearing", date: iso, time: "9:30 AM", title: "Hearing on motion to compel", location: "Room 4B, 100 Main St" }];
    // An exhibit with one page image
    const c = Object.assign(document.createElement("canvas"), { width: 300, height: 400 });
    const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, 300, 400); x.fillStyle = "#000"; x.font = "30px sans-serif"; x.fillText("LEASE", 90, 200);
    CaseDocs.add(caseData, { id: "Exhibit 1", name: "Lease.pdf", userDescription: "The lease", pages: [{ imageBase64: c.toDataURL("image/png"), rawText: "LEASE" }] }, "exhibit");
    const h = HearingPrep.hearings(caseData, { today: DiscoveryResponse.todayIso() })[0];
    HearingPrep.save(caseData, h, { argument: { headline: "They never answered", points: [{ point: "No answers after two letters", cites: [] }], ask: "Order answers within 14 days" },
      questions: [{ question: "Did you confer?", answer: "Yes, twice by letter", cites: [] }], exhibits: [{ ref: "#[Exhibit 1]", why: "the lease" }], reminders: [] });
    saveCaseState();
    return iso;
  });

  // Send it: no phone has Court day yet, so SuperSuit offers to add it
  await page.evaluate(() => { openCourtDayKit(); });
  const kit = page.locator("dialog[open]").last();
  await kit.getByRole("button", { name: "Send to my phone" }).click();
  const ask = page.locator("dialog[open]").last();
  await expect(ask).toContainText("Add Court day to your phone?");
  await ask.getByRole("button", { name: "Open Phone apps" }).click();
  const apps = page.locator("dialog[open]").last();
  await apps.locator(".pa-app-card[data-app='court'] .pa-add").click();
  const shown = (await page.locator(".phone-qr-url").last().textContent()).trim();
  const url = new URL(new URL(shown).pathname, page.url()).href;

  const phoneCtx = await browser.newContext({ viewport: { width: 390, height: 800 } });
  const phone = await phoneCtx.newPage();
  await phone.goto(url);
  await expect(phone.locator("#ctReady")).toContainText("Ready with no signal ✓ (1 page", { timeout: 15_000 });
  await phone.waitForFunction(() => navigator.serviceWorker.ready.then(() => true));
  await phone.reload();
  await phone.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 15_000 });

  // In the courthouse: no signal
  await phoneCtx.setOffline(true);
  await phone.reload();
  await expect(phone.locator(".ct-title")).toHaveText("Hearing on motion to compel");
  await expect(phone.locator(".ct-screen")).toContainText("Arrive by 9:00 AM");
  await phone.locator(".ct-bring input").first().check();
  await phone.getByRole("tab", { name: "Outline" }).click();
  await expect(phone.locator(".ct-section").first()).toContainText("No answers after two letters");
  await phone.locator("#ctBig").check();
  await expect(phone.locator(".ct-screen.ct-big")).toHaveCount(1);
  await phone.locator("#ctGo").click();
  await expect(phone.locator("#ctGo")).toHaveText("Pause");
  await phone.getByRole("tab", { name: "Exhibits" }).click();
  await phone.locator(".ct-exhibit").first().click();
  const img = phone.locator(".ct-viewer img");
  await expect(img).toBeVisible();
  expect(await img.evaluate(i => i.complete && i.naturalWidth)).toBe(300);
  if (process.env.CT_SHOT2) await phone.screenshot({ path: process.env.CT_SHOT2 });
  await phone.locator(".ct-viewer [data-close]").click();
  await phone.getByRole("tab", { name: "Objections" }).click();
  await expect(phone.locator(".ct-objections")).toContainText("Objection, Your Honor. Hearsay.");
  await phone.getByRole("tab", { name: "Today" }).click();
  await expect(phone.locator(".ct-bring input").first()).toBeChecked();
  if (process.env.CT_SHOT) await phone.screenshot({ path: process.env.CT_SHOT, fullPage: true });
  await phone.getByRole("tab", { name: "Notes" }).click();
  await phone.locator("#ctNote").fill("Judge granted it. Answers due in 14 days.");
  await phone.locator("#ctNextDate").fill("2031-04-02");
  await phone.locator("#ctNextWhat").fill("Status conference");
  await phone.locator("#ctSave").click();
  await expect(phone.locator("#cpSent li.is-waiting")).toHaveCount(1);
  if (process.env.CT_SHOT3) await phone.screenshot({ path: process.env.CT_SHOT3 });
  await phoneCtx.setOffline(false);
  await phone.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(phone.locator("#cpSent li.is-waiting")).toHaveCount(0, { timeout: 15_000 });
  await phoneCtx.close();

  // Back home: the note is kept with the hearing and the next date goes on the calendar
  await page.evaluate(() => document.querySelectorAll("dialog[open]").forEach(d => d.close()));
  await page.locator("#phoneAppsBtn").click();
  const inbox = page.locator("dialog[open]").last();
  await expect(inbox.locator(".pa-item")).toContainText("next date 2031-04-02 (Status conference)");
  await inbox.getByRole("button", { name: "Keep with the hearing" }).click();
  const offer = page.locator("dialog[open]").last();
  await expect(offer).toContainText("Add this court date?");
  await offer.getByRole("button", { name: "Add to the calendar" }).click();
  await expect.poll(() => page.evaluate(() => caseData.clerkCalendarEvents.some(e => e.date === "2031-04-02" && /Status conference/.test(e.title)))).toBe(true);
  const notes = await page.evaluate(d => CourtDay.notes(caseData, HearingPrep.hearings(caseData).find(h => h.date === d).key), day);
  expect(notes.map(n => [n.text, n.nextDate])).toEqual([["Judge granted it. Answers due in 14 days.", "2031-04-02"]]);
  await page.evaluate(() => document.querySelectorAll("dialog[open]").forEach(d => d.close()));
  await page.evaluate(() => { openCourtDayKit(); });
  await expect(page.locator("dialog[open] .cdk-notes")).toContainText("Judge granted it");
  if (process.env.CT_SHOT4) await page.locator("dialog[open]").last().screenshot({ path: process.env.CT_SHOT4 });
});
