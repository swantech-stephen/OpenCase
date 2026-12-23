// Take a note from the page: in the page viewer, drag a square; the words in it are read, shown beside the piece of
// the page, and saved as a Testify note that names the document and page and is attached to the document
const { test, expect, openApp, fixture } = require("./helpers");

async function drag(page, viewer) {
  const img = viewer.locator(".pv-stage img").first();
  await expect(img).toBeVisible();
  const box = await img.boundingBox();
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.4, { steps: 6 });
  await page.mouse.up();
}

test("drag a square on a page: its words and the page go into a Testify note", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => startEmptyCase());
  await page.setInputFiles("#fileInput", [fixture("medical.pdf")]);
  await page.waitForFunction(() => CaseDocs.exhibits(caseData).length === 1, null, { timeout: 20_000 });
  await page.waitForTimeout(600);
  // The reading itself is OCR's job; here it answers at once, and says what it was handed
  await page.evaluate(() => { window.clipSeen = []; window.ocrImageText = async img => { clipSeen.push(String(img).slice(0, 22)); return "Patient seen  \n for a sprained wrist."; }; });

  await page.evaluate(() => openPageViewer("exhibit", 0, 1));
  const viewer = page.locator("dialog").filter({ has: page.locator(".pv-stage") });
  await viewer.locator('[data-pv="annotate"]').click();
  // Take a note is the tool annotate mode starts with
  await expect(viewer.locator('button[data-ann-tool="clip"]')).toHaveAttribute("aria-pressed", "true");
  await drag(page, viewer);

  const dlg = page.locator("dialog.app-dialog").filter({ has: page.locator(".clip-note") });
  await expect(dlg).toContainText("Exhibit 1, Pg 2");
  await expect(dlg.locator(".clip-note-img")).toBeVisible();
  await expect(dlg.locator(".clip-note-text")).toHaveValue("Patient seen  \n for a sprained wrist.");
  await expect(dlg.locator(".clip-note-status")).toContainText("Compare it with the picture");
  expect(await page.evaluate(() => clipSeen)).toEqual(["data:image/png;base64,"]);
  if (process.env.CLIP_SHOT) await page.screenshot({ path: process.env.CLIP_SHOT });
  await dlg.locator(".clip-note-mine").fill("Shows the injury was treated the same day");
  await dlg.getByRole("button", { name: "Save to Testify" }).click();
  await expect(dlg).toHaveCount(0);

  const got = await page.evaluate(() => ({ notes: caseData.testify, uid: CaseDocs.exhibits(caseData)[0].uid, marks: CaseDocs.exhibits(caseData)[0].pages[1].annotations || [] }));
  expect(got.notes).toHaveLength(1);
  expect(got.notes[0].text).toBe("Shows the injury was treated the same day\n\n\u201cPatient seen\n for a sprained wrist.\u201d\n\nFrom Exhibit 1, Pg 2.");
  expect(got.notes[0].files).toEqual([got.uid]);
  expect(got.notes[0].ref).toBe("Exhibit 1, Pg 2");
  expect(got.notes[0].sha256).toMatch(/^[0-9a-f]{64}$/);
  // the square stays on the page as a box
  expect(got.marks.map(a => a.type)).toEqual(["box"]);
  expect(got.marks[0].w).toBeGreaterThan(0.4);

  // Cancel keeps nothing; a click with no drag opens nothing
  await drag(page, viewer);
  await page.locator("dialog.app-dialog").filter({ has: page.locator(".clip-note") }).getByRole("button", { name: "Cancel" }).click();
  expect(await page.evaluate(() => [caseData.testify.length, CaseDocs.exhibits(caseData)[0].pages[1].annotations.length])).toEqual([1, 1]);
});

test("when the words can't be read, the note can still be typed and saved; a locked exhibit takes notes but no box", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => startEmptyCase());
  await page.setInputFiles("#fileInput", [fixture("medical.pdf")]);
  await page.waitForFunction(() => CaseDocs.exhibits(caseData).length === 1, null, { timeout: 20_000 });
  await page.waitForTimeout(600);
  await page.evaluate(() => { window.ocrImageText = async () => { throw new Error("no reader"); }; CaseDocs.exhibits(caseData)[0].filed = true; });
  await page.evaluate(() => openPageViewer("exhibit", 0, 0));
  const viewer = page.locator("dialog").filter({ has: page.locator(".pv-stage") });
  await viewer.locator('[data-pv="annotate"]').click();
  await drag(page, viewer);
  const dlg = page.locator("dialog.app-dialog").filter({ has: page.locator(".clip-note") });
  await expect(dlg.locator(".clip-note-status")).toContainText("type what it says");
  await expect(dlg.locator(".clip-note-box")).toHaveCount(0);
  await dlg.locator(".clip-note-text").fill("Typed by hand");
  await dlg.getByRole("button", { name: "Save to Testify" }).click();
  const got = await page.evaluate(() => ({ text: caseData.testify[0].text, marks: (CaseDocs.exhibits(caseData)[0].pages[0].annotations || []).length }));
  expect(got).toEqual({ text: "\u201cTyped by hand\u201d\n\nFrom Exhibit 1, Pg 1.", marks: 0 });
});
