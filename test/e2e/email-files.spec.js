// Email files (#125): an .eml becomes an exhibit with its headers and body, its attachment its own linked exhibit,
// and its From/To/Cc/Date fill in the privilege log entry
const { test, expect, openApp, fixture } = require("./helpers");

test("an uploaded email becomes an exhibit, its attachment a linked exhibit, and its headers fill the privilege log", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => startEmptyCase());
  await page.setInputFiles("#fileInput", fixture("email.eml"));
  await page.waitForFunction(() => CaseDocs.exhibits(caseData).length === 2, null, { timeout: 20_000 });

  const info = await page.evaluate(() => {
    const [email, att] = CaseDocs.exhibits(caseData);
    return {
      emailText: email.pages[0].rawText,
      attName: att.name, attText: att.pages[0].rawText,
      linked: email.emailAttachments.length === 1 && Boolean(att.attachmentOf),
      originals: [originalsOf(email)[0]?.name, originalsOf(att)[0]?.name],
      defaults: ProductionExport.privilegeDefaults(email)
    };
  });
  expect(info.emailText).toMatch(/^From: Dana Smith <dana@lawfirm\.example>\nTo: Ann Client <ann@example\.com>\nCc: Bob <bob@example\.com>\nDate: May 5, 2026, 6:30 PM UTC\nSubject: Re: repair invoice/);
  expect(info.emailText).toContain("Attachments: invoice.txt (each added as its own exhibit)");
  expect(info.emailText).toContain("Ann, the invoice is attached.");
  expect(info.attName).toBe("invoice.txt");
  expect(info.attText).toContain("Repair invoice: $1,200");
  expect(info.linked).toBe(true);
  expect(info.originals).toEqual(["email.eml", "invoice.txt"]);
  expect(info.defaults).toEqual({ date: "2026-05-05", author: "Dana Smith <dana@lawfirm.example>", recipients: "Ann Client <ann@example.com>; Bob <bob@example.com>", docType: "Email" });

  // The cards link both ways, and follow renumbering
  const cards = page.locator(".exhibit-card");
  await expect(cards.nth(0).locator(".email-links")).toContainText("Attachments: Exhibit 2");
  await expect(cards.nth(1).locator(".email-links")).toContainText("Attached to the email in Exhibit 1");
  await page.evaluate(() => { moveExhibitGroup(1, -1); });
  await expect(page.locator(".exhibit-card").nth(0).locator(".email-links")).toContainText("Attached to the email in Exhibit 2");
});
