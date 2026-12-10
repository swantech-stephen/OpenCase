// Message imports (issue #212): a WhatsApp export (.zip with a photo) dropped on the documents opens the import
// dialog; the conversation becomes an exhibit with a page per day, the photo as its own page, every message
// numbered and citable as #[Exhibit 1, msg N], and the export kept as the original.
const { test, expect, openApp } = require("./helpers");

test("import a WhatsApp export with its media as a citable thread", async ({ page }) => {
  await openApp(page);
  const done = page.evaluate(async () => {
    const chat = "12/30/23, 9:15 PM - Landlord: I will fix the heater tomorrow\n12/31/23, 10:02 AM - Me: Still cold.\n12/31/23, 10:05 AM - Landlord: IMG-20231231-WA0001.png (file attached)\nHere it is\n01/05/24, 8:00 AM - Landlord: Rent is late";
    const png = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="), c => c.charCodeAt(0));
    const zip = fflate.zipSync({ "WhatsApp Chat with Landlord.txt": fflate.strToU8(chat), "IMG-20231231-WA0001.png": png });
    await handleFiles([new File([zip], "WhatsApp Chat with Landlord.zip", { type: "application/zip" })]);
  });
  const dlg = page.locator(".app-dialog", { hasText: "Import messages" });
  await expect(dlg).toContainText("WhatsApp: Landlord");
  await expect(dlg).toContainText("4 messages · 2023-12-30 – 2024-01-05");
  await dlg.locator("[data-to]").fill("2023-12-31");
  await dlg.getByRole("button", { name: "Import" }).click();
  await done;

  const ex = await page.evaluate(() => CaseDocs.exhibits(caseData)[0]);
  expect(ex.messageImport.count).toBe(3);
  expect(ex.pages.map(p => p.messageRange)).toEqual([[1, 1], [2, 3], [3, 3]]);
  expect(ex.pages[1].rawText).toContain("#3 10:05 AM  Landlord: Here it is [attachment: IMG-20231231-WA0001.png]");
  expect(ex.pages[2].imageBase64).toMatch(/^data:image\/png;base64,/);
  expect(ex.pages[0].original.name).toBe("WhatsApp Chat with Landlord.zip");
  expect(ex.pages[2].original.name).toBe("IMG-20231231-WA0001.png");
  expect(ex.pages.map(p => p.rawText).join("\n")).not.toContain("Rent is late");
  expect(await page.evaluate(() => ExhibitRef.resolve(caseData, "Exhibit 1, msg 2"))).toEqual({ kind: "exhibit", index: 0, page: 1 });
  await expect(page.locator(".exhibit-card").first()).toContainText("WhatsApp: Landlord: 3 messages");

  // A plain text file is still just a document
  await page.evaluate(() => handleFiles([new File(["Meeting notes\nCall Bob"], "notes.txt", { type: "text/plain" })]));
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData).length)).toBe(2);
});
