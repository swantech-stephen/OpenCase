// Receipts (companion app): a receipt snapped on the phone with its amount becomes a Payments line cited to the
// photo, which is added as evidence, sorted into an expense category.
const { test, expect, openApp } = require("./helpers");

// A tiny PNG, standing in for a photo of the receipt
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

test("Receipts: a receipt from the phone becomes a Payments line with its photo as proof", async ({ page, browser }) => {
  await openApp(page);
  await page.evaluate(() => startEmptyCase());
  await page.locator("#phoneAppsBtn").click();
  const dlg = page.locator("dialog[open]").last();
  await dlg.locator(".pa-app-card[data-app='receipts'] .pa-add").click();
  const shown = (await page.locator(".phone-qr-url").last().textContent()).trim();
  const url = new URL(new URL(shown).pathname, page.url()).href;

  const phoneCtx = await browser.newContext({ viewport: { width: 390, height: 800 } });
  const phone = await phoneCtx.newPage();
  await phone.goto(url);
  await phone.locator(".ml-choice", { hasText: "I got paid" }).click();
  await expect(phone.locator("#rcWhoLabel")).toHaveText("Paid by");
  await phone.locator(".ml-choice", { hasText: "I paid" }).click();
  await expect(phone.locator("#rcWhoLabel")).toHaveText("Paid to");
  // No amount: it asks for one and sends nothing
  await phone.locator("#rcSave").click();
  await expect(phone.locator("#rcError")).toHaveText("Type the amount, like 42.10.");
  await phone.locator("#rcPick").setInputFiles({ name: "receipt.png", mimeType: "image/png", buffer: PNG });
  await expect(phone.locator("#rcCount")).toHaveText("1 photo attached ✓");
  await phone.locator("#rcAmount").fill("$42.10");
  await phone.locator("#rcVendor").fill("Hardware store");
  await phone.locator("#rcWhat").fill("Fencing wire");
  await phone.locator("#rcOn").fill("2026-03-03");
  if (process.env.RC_SHOT) await phone.screenshot({ path: process.env.RC_SHOT, fullPage: true });
  await phone.locator("#rcSave").click();
  await expect(phone.locator("#rcError")).toBeHidden();
  await expect(phone.locator("#cpSent li")).toHaveCount(1);
  await expect(phone.locator("#cpSent li.is-waiting")).toHaveCount(0, { timeout: 15_000 });
  await expect(phone.locator("#rcAmount")).toHaveValue("");
  await phoneCtx.close();

  await page.evaluate(() => document.querySelectorAll("dialog[open]").forEach(d => d.close()));
  await page.locator("#phoneAppsBtn").click();
  const inbox = page.locator("dialog[open]").last();
  await expect(inbox.locator(".pa-item")).toHaveCount(1);
  await expect(inbox.locator(".pa-item")).toContainText("Paid $42.10 to Hardware store, 2026-03-03: Fencing wire");
  if (process.env.RC_SHOT2) await inbox.screenshot({ path: process.env.RC_SHOT2 });
  await inbox.getByRole("button", { name: "Add to Payments" }).click();

  await expect.poll(() => page.evaluate(() => (caseData.payments?.lines || []).length)).toBe(1);
  const line = await page.evaluate(() => caseData.payments.lines[0]);
  expect(line).toMatchObject({ date: "2026-03-03", description: "Hardware store: Fencing wire", amount: 4210, kind: "receipt", source: "phone" });
  const proof = await page.evaluate(cite => CaseDocs.exhibits(caseData).find(x => cite.startsWith(`${x.id},`))?.companionSource?.app, line.cite);
  expect(proof).toBe("receipts");
});
