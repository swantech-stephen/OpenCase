// Witness link (#1137): a link made from a witness's statement; on the phone they read what it is, answer in their
// own words, add a photo, read the declaration made from their answers and sign it; in SuperSuit the answers land
// in their statement, the statement is signed, and the signed text's fingerprint is checked.
const { test, expect, openApp } = require("./helpers");

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

test("Witness link: a witness answers and signs on the phone, and it lands in their statement", async ({ page, browser }) => {
  test.setTimeout(90_000);
  await openApp(page);
  await page.evaluate(() => startEmptyCase());
  await page.evaluate(() => {
    caseData.people = [{ id: "p1", name: "Carol Diaz", role: "Witness", organization: "", contact: "", aliases: [], notes: "", proposed: false }];
    caseData.timeline = [{ date: "2026-05-02", event: "Carol Diaz saw the truck hit the fence", status: "Undisputed" }];
    saveCaseState(); renderAll();
  });
  await page.evaluate(() => { openWitnessStatement("p1"); });
  const dlg = page.locator(".app-dialog", { hasText: "Witness statement: Carol Diaz" });
  await dlg.locator(".ws-link-section summary").click();
  await dlg.getByRole("button", { name: "Make a link for Carol Diaz" }).click();
  await expect(dlg.locator(".ws-wlinks li")).toHaveCount(1);
  await expect(dlg.locator(".ws-wlinks li")).toContainText("works until");
  const shown = (await dlg.locator(".phone-qr-url").textContent()).trim();
  const url = new URL(new URL(shown).pathname, page.url()).href;
  if (process.env.WT_SHOT3) await dlg.locator(".ws-link-section").screenshot({ path: process.env.WT_SHOT3 });
  await page.evaluate(() => document.querySelectorAll("dialog[open]").forEach(d => d.close()));

  const phoneCtx = await browser.newContext({ viewport: { width: 390, height: 800 } });
  const phone = await phoneCtx.newPage();
  await phone.goto(url);
  await expect(phone.locator(".wt-intro")).toContainText("Hello, Carol Diaz");
  await expect(phone.locator(".wt-intro")).toContainText("goes only to the person who sent you this link");
  await expect(phone.locator("#cpCert")).toBeHidden();
  await expect(phone.locator(".cp-owner-only").first()).toBeHidden();
  const qs = phone.locator(".wt-questions textarea");
  await expect(qs).toHaveCount(4);
  await qs.nth(0).fill("Carol Diaz. I live at 12 Oak St.");
  await qs.nth(2).fill("I saw a white truck back into the fence.\nIt was about 3 pm.");
  await phone.locator("#wtPick").setInputFiles({ name: "fence.png", mimeType: "image/png", buffer: PNG });
  await expect(phone.locator("#wtFiles li")).toHaveCount(1);
  // Answers are kept on the phone as they're typed
  await phone.reload();
  await expect(phone.locator(".wt-questions textarea").nth(2)).toHaveValue("I saw a white truck back into the fence.\nIt was about 3 pm.");
  await phone.locator("#wtPick").setInputFiles({ name: "fence.png", mimeType: "image/png", buffer: PNG });

  await phone.locator("#wtReview").click();
  await expect(phone.locator("#wtText")).toContainText("DECLARATION OF CAROL DIAZ");
  await expect(phone.locator("#wtText")).toContainText("3. I saw a white truck back into the fence. It was about 3 pm.");
  await phone.locator("#wtPlace").fill("Macon, Georgia");
  await phone.locator("#wtDate").fill("2026-12-20");
  await expect(phone.locator("#wtSend")).toBeDisabled();
  await phone.locator("#wtTrue").check();
  const pad = await phone.locator("#wtPad").boundingBox();
  await phone.mouse.move(pad.x + 20, pad.y + 60); await phone.mouse.down();
  await phone.mouse.move(pad.x + 120, pad.y + 30, { steps: 5 }); await phone.mouse.move(pad.x + 220, pad.y + 70, { steps: 5 }); await phone.mouse.up();
  await expect(phone.locator("#wtSend")).toBeEnabled();
  if (process.env.WT_SHOT) await phone.screenshot({ path: process.env.WT_SHOT, fullPage: true });
  await phone.locator("#wtSend").click();
  await expect(phone.locator("#wtDone")).toContainText("Thank you");
  await expect(phone.locator("#cpSent li.is-waiting")).toHaveCount(0, { timeout: 15_000 });
  await expect(phone.locator("#cpSent li")).toHaveCount(1);
  await phoneCtx.close();

  await page.locator("#phoneAppsBtn").click();
  const inbox = page.locator("dialog[open]").last();
  await expect(inbox.locator(".pa-item")).toContainText("2 answers, signed by Carol Diaz on 2026-12-20 at Macon, Georgia.");
  await inbox.getByRole("button", { name: "Add to their statement" }).click();
  await expect.poll(() => page.evaluate(() => (caseData.statements || [])[0]?.status)).toBe("signed");
  const s = await page.evaluate(() => caseData.statements[0]);
  expect(s.questions[2].a).toBe("I saw a white truck back into the fence.\nIt was about 3 pm.");
  expect(s.paragraphs.map(p => p.text)).toEqual(["Carol Diaz. I live at 12 Oak St.", "I saw a white truck back into the fence. It was about 3 pm."]);
  expect(s.paragraphs[1].facts.length).toBe(1);   // still tied to the fact it was asked about
  expect(s.signedAt).toBe("2026-12-20");
  expect(s.phoneSigned).toMatchObject({ place: "Macon, Georgia", signer: "Carol Diaz", matches: true });
  expect(s.phoneSigned.signature).toMatch(/^data:image\/png;base64,/);
  const ex = await page.evaluate(() => CaseDocs.exhibits(caseData).map(x => ({ id: x.id, d: x.userDescription })));
  expect(ex.length).toBe(2);
  expect(ex.find(x => x.id === s.signedExhibit).d).toBe("Signed declaration of Carol Diaz (signed on their phone)");
  expect(ex.some(x => /sent with their witness statement/.test(x.d))).toBe(true);

  await page.evaluate(() => document.querySelectorAll("dialog[open]").forEach(d => d.close()));
  await page.evaluate(() => { openWitnessStatement("p1"); });
  const again = page.locator(".app-dialog", { hasText: "Witness statement: Carol Diaz" });
  await expect(again.locator(".ws-phone-signed")).toContainText("The text that arrived is the text they signed ✓");
  if (process.env.WT_SHOT2) await again.screenshot({ path: process.env.WT_SHOT2 });
});
