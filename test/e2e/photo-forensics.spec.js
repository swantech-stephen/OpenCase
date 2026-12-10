// Photo forensics (issue #216): an edited photo shows the conflicting dates and the editing software, with an
// error level analysis and reverse search links, and the findings are saved on the exhibit. A video frame can be
// captured as a new citable page.
const fs = require("fs");
const path = require("path");
const { test, expect, openApp } = require("./helpers");

test("check an edited photo and save the findings", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => startEmptyCase());
  // The sample photo, re-tagged as saved by Photoshop (same length, so the EXIF offsets still hold)
  const bytes = fs.readFileSync(path.join(__dirname, "..", "fixtures", "exif-sample.jpg"));
  const at = bytes.indexOf("Fixture Editor 2.1");
  Buffer.from("Adobe Photoshop 25").copy(bytes, at);
  await page.setInputFiles("#fileInput", { name: "scene.jpg", mimeType: "image/jpeg", buffer: bytes });
  await page.waitForFunction(() => CaseDocs.exhibits(caseData)[0]?.pages[0]?.original?.id, null, { timeout: 20_000 });

  await page.evaluate(() => openPageViewer("exhibit", 0, 0));
  const viewer = page.locator("dialog.page-viewer");
  await viewer.getByRole("button", { name: /Check photo/ }).click();
  const box = page.locator(".photo-forensics");
  await expect(box.locator(".pf-warnings li[data-kind='date-conflict']")).toContainText("Dates disagree");
  await expect(box.locator(".pf-warnings li[data-kind='software']")).toContainText("Adobe Photoshop 25");
  await expect(box.locator(".pf-source")).toContainText("(original file)");
  await expect(box.locator(".pf-hash")).toContainText(/SHA-256 [0-9a-f]{64}/);
  await expect(box.locator("canvas.pf-ela")).toBeVisible();
  await expect(box.locator(".pf-links a")).toHaveCount(4);
  await expect(box.locator(".pf-meta summary")).toContainText(/All metadata \(\d+ fields\)/);

  await box.getByRole("button", { name: "Save findings to the exhibit" }).click();
  await expect(box.locator(".pf-saved")).toContainText("Saved");
  const saved = await page.evaluate(() => CaseDocs.exhibits(caseData)[0].forensics);
  expect(saved).toHaveLength(1);
  expect(saved[0].warnings.map(w => w.kind)).toEqual(expect.arrayContaining(["date-conflict", "software"]));
  expect(saved[0].ela.quality).toBe(0.9);
  expect(saved[0].versions.exifr).toBeTruthy();
  expect(saved[0].sha256).toMatch(/^[0-9a-f]{64}$/);
});

test("capture a video frame as a page of the exhibit", async ({ page }) => {
  await openApp(page);
  const result = await page.evaluate(async () => {
    startEmptyCase();
    const canvas = document.createElement("canvas");
    canvas.width = 320; canvas.height = 180;
    const g = canvas.getContext("2d");
    g.fillStyle = "#c00"; g.fillRect(0, 0, 320, 180);
    const video = document.createElement("video");
    video.muted = true;
    video.srcObject = canvas.captureStream(10);
    document.body.append(video);
    await video.play();
    await new Promise(r => setTimeout(r, 300));
    const ex = { id: "Exhibit 1", pages: [{ sourceFile: "clip.mp4", media: { kind: "video", name: "clip.mp4" } }] };
    const added = captureVideoFrame(ex, video, ex.pages[0]);
    video.remove();
    return { pages: ex.pages.length, text: added.rawText, image: added.imageBase64.slice(0, 23), frameOf: added.frameOf.file };
  });
  expect(result.pages).toBe(2);
  expect(result.text).toMatch(/^Frame at 0:0\d of clip\.mp4$/);
  expect(result.image).toBe("data:image/jpeg;base64,");
  expect(result.frameOf).toBe("clip.mp4");
});
