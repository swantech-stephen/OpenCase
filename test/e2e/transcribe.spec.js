// Local transcription (issue #213): Transcribe a recording, rename a speaker, add a line to the chronology,
// cite the moment, and export with a certificate. The Whisper service is a stand-in (start-server.js).
const { test, expect, openApp } = require("./helpers");

function silentWav(seconds) {
  const rate = 8000, n = rate * seconds, buf = Buffer.alloc(44 + n * 2);
  buf.write("RIFF", 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write("WAVE", 8); buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write("data", 36); buf.writeUInt32LE(n * 2, 40);
  return buf;
}

test("transcribe a recording and cite a moment of it", async ({ page }) => {
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); transcribeRecording.pollMs = 200; });
  await page.setInputFiles("#fileInput", { name: "call.wav", mimeType: "audio/wav", buffer: silentWav(12) });
  await page.waitForFunction(() => CaseDocs.exhibits(caseData)[0]?.pages[0]?.original?.id, null, { timeout: 20_000 });

  await page.evaluate(() => openPageViewer("exhibit", 0, 0));
  const viewer = page.locator("dialog.page-viewer");
  await viewer.getByRole("button", { name: "Transcribe" }).click();
  const lines = viewer.locator(".pv-transcript-lines li");
  await expect(lines).toHaveCount(3);
  await expect(lines.nth(1)).toContainText("Speaker 2:");
  await expect(lines.nth(1)).toContainText("I got it on March 3rd");

  // Rename a speaker; the lines and the case's text follow
  await viewer.getByLabel("Name for speaker 2").fill("Mr. Jones");
  await viewer.getByLabel("Name for speaker 2").press("Enter");
  await expect(viewer.locator(".pv-transcript-lines li").nth(1)).toContainText("Mr. Jones:");
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData)[0].pages[0].rawText)).toContain("[00:03] Mr. Jones: Yes, I got it");

  // Search filters the lines
  await viewer.getByLabel("Search the transcript").fill("court");
  await expect(viewer.locator(".pv-transcript-lines li:visible")).toHaveCount(1);
  await viewer.getByLabel("Search the transcript").fill("");

  // Add a line to the chronology, cited to its moment
  await viewer.locator(".pv-transcript-lines li").nth(1).getByRole("button", { name: "Add to chronology" }).click();
  const fact = await page.evaluate(() => caseData.timeline.at(-1).event);
  expect(fact).toContain("Mr. Jones: “Yes, I got it on March 3rd and I'm not paying it.” #[Exhibit 1, 00:03]");

  // Export with a certificate
  const [download] = await Promise.all([page.waitForEvent("download"), viewer.getByRole("button", { name: "Export with certificate" }).click()]);
  const text = require("fs").readFileSync(await download.path(), "utf8");
  expect(text).toContain("[00:00] Speaker 1: Did you get the repair invoice?");
  expect(text).toContain("call.wav");
  expect(text.toLowerCase()).toContain("certificate");

  // The citation opens the player at that second
  await page.keyboard.press("Escape");
  await expect(viewer).toHaveCount(0);
  await page.evaluate(() => goToExhibitRef("Exhibit 1, 00:03"));
  await expect(viewer).toBeVisible();
  await expect(viewer.locator("audio, video").first()).toHaveAttribute("data-seek-to", "3");
  await expect(viewer.locator(".pv-transcript-lines li")).toHaveCount(3);
});
