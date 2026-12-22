// Care visits (#1236): two visits logged on the phone are accepted into the record of care; the next appointment is
// on the calendar, the payment in Payments, the miles in the vehicle log, and the visit with no bill says so.
const { test, expect, openApp } = require("./helpers");

test("Care visits: two visits from the phone, the timeline, the calendar and the visit with no bill", async ({ page, browser }) => {
  await openApp(page);
  const day = n => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
  const old = day(90), recent = day(5), next = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  await page.evaluate(({ recent }) => {
    startEmptyCase();
    caseData.medicalBills = { bills: [{ id: "MB1", provider: "Valley Physical Therapy, LLC", serviceOn: recent, lines: [] }] };
    Equipment.add(caseData, { name: "Pickup", kind: "vehicle" });
    saveCaseState();
  }, { recent });

  await page.locator("#phoneAppsBtn").click();
  const apps = page.locator("dialog[open]").last();
  await apps.locator(".pa-app-card[data-app='care'] .pa-add").click();
  const shown = (await apps.locator(".pa-app-card[data-app='care'] .phone-qr-url").textContent()).trim();
  const url = new URL(new URL(shown).pathname, page.url()).href;
  await page.evaluate(() => document.querySelectorAll("dialog[open]").forEach(d => d.close()));

  const phoneCtx = await browser.newContext({ viewport: { width: 390, height: 900 } });
  const phone = await phoneCtx.newPage();
  await phone.goto(url);
  // The case's providers are offered
  await expect(phone.locator("#cvProviders option")).toHaveCount(1);
  expect(await phone.locator("#cvProviders option").getAttribute("value")).toBe("Valley Physical Therapy, LLC");

  await phone.locator("#cvOn").fill(old);
  await phone.locator("#cvProvider").fill("Dr. Ana Ruiz");
  await phone.locator("#cvKind").selectOption("doctor");
  await phone.locator("#cvWhat").fill("Checked the shoulder, ordered physical therapy");
  await phone.getByRole("button", { name: "Save to SuperSuit" }).click();
  await expect(phone.locator("#cvProvider")).toHaveValue("");

  await phone.locator("#cvOn").fill(recent);
  await phone.locator("#cvProvider").fill("Valley Physical Therapy, LLC");
  await phone.locator("#cvKind").selectOption("pt");
  await phone.locator("#cvWhat").fill("Evaluation");
  await phone.locator("#cvNextOn").fill(next);
  await phone.locator("#cvNextTime").fill("09:30");
  await phone.locator("#cvNextWhat").fill("PT session 2");
  await phone.locator("#cvPaid").fill("40");
  await phone.locator("#cvMiles").fill("24");
  if (process.env.SHOT) await phone.screenshot({ path: process.env.SHOT, fullPage: true });
  await phone.getByRole("button", { name: "Save to SuperSuit" }).click();
  await expect(phone.locator("#cpSent li")).toHaveCount(2);
  await expect(phone.locator("#cpSent li.is-waiting")).toHaveCount(0, { timeout: 15_000 });
  await phoneCtx.close();

  await page.locator("#phoneAppsBtn").click();
  const inbox = page.locator("dialog[open]").last();
  await expect(inbox.locator(".pa-item")).toHaveCount(2);
  for (const who of ["Dr. Ana Ruiz", "Valley Physical Therapy"]) {
    await inbox.locator(".pa-item", { hasText: who }).getByRole("button", { name: "Add to the record of care" }).click();
  }
  await expect(inbox.locator(".pa-item")).toHaveCount(0);
  await page.evaluate(() => document.querySelectorAll("dialog[open]").forEach(d => d.close()));

  const out = await page.evaluate(() => ({ visits: CareVisits.list(caseData).map(v => [v.provider, v.kind, v.source]), cal: caseData.clerkCalendarEvents.map(e => [e.title, e.date, e.time]),
    pay: Payments.state(caseData).lines.map(l => [l.description, l.amount]), trips: (caseData.vehicleTrips || []).map(t => t.miles) }));
  expect(out.visits).toEqual([["Dr. Ana Ruiz", "doctor", "phone"], ["Valley Physical Therapy, LLC", "pt", "phone"]]);
  expect(out.cal).toEqual([["Appointment: Valley Physical Therapy, LLC (PT session 2)", next, "09:30"]]);
  expect(out.pay).toEqual([["Valley Physical Therapy, LLC: physical therapy visit", 4000]]);
  expect(out.trips).toEqual([24]);

  await page.evaluate(() => openCareVisits());
  const cv = page.locator("dialog[open]").last();
  await expect(cv.locator(".cv-sum")).toContainText("2 visits with 2 providers");
  await expect(cv.locator(".cv-gaps")).toContainText("Dr. Ana Ruiz: no bill yet after 90 days");
  await expect(cv.locator(".cv-next")).toContainText(`${next} 09:30 · Valley Physical Therapy, LLC · PT session 2`);
  await expect(cv.locator(".cv-table tbody tr")).toHaveCount(2);
  await expect(cv.locator(".cv-table tbody tr", { hasText: "Valley" })).toContainText("Billed");
  if (process.env.SHOT2) await cv.screenshot({ path: process.env.SHOT2 });
  await cv.getByRole("button", { name: "Draft a letter asking for it" }).click();
  await expect(cv.locator(".cv-gaps")).toContainText("Asked for it");
  expect(await page.evaluate(() => (caseData.drafts || []).map(d => d.title).filter(t => /Itemized bill request/.test(t)))).toEqual(["Itemized bill request: Dr. Ana Ruiz"]);
});
