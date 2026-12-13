// Audio/video clipper (issue #277): clip part of a transcribed recording with captions; the clip is added as a new
// exhibit with its captions as its transcript and a certificate of excerpt; the agent tool does the same.
const { test, expect, openApp } = require("./helpers");

function toneWav(seconds) {
  const rate = 8000, n = rate * seconds, buf = Buffer.alloc(44 + n * 2);
  buf.write("RIFF", 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write("WAVE", 8); buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write("data", 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round(Math.sin(i / 8) * 3000), 44 + i * 2);
  return buf;
}

test("clip a recording with captions into a new exhibit with a certificate", async ({ page }) => {
  test.setTimeout(90_000);
  await openApp(page);
  await page.evaluate(() => { startEmptyCase(); transcribeRecording.pollMs = 200; });
  await page.setInputFiles("#fileInput", { name: "call.wav", mimeType: "audio/wav", buffer: toneWav(12) });
  await page.waitForFunction(() => CaseDocs.exhibits(caseData)[0]?.pages[0]?.original?.id, null, { timeout: 20_000 });

  await page.evaluate(() => openPageViewer("exhibit", 0, 0));
  const viewer = page.locator("dialog.page-viewer");
  await viewer.getByRole("button", { name: "Transcribe" }).click();
  await expect(viewer.locator(".pv-transcript-lines li")).toHaveCount(3);

  const clip = viewer.locator(".pv-clip");
  await clip.getByLabel("Clip start").fill("0:02");
  await clip.getByLabel("Clip end").fill("0:05");
  await clip.getByRole("button", { name: "Make clip" }).click();
  await expect(clip.locator("[data-clip-note]")).toContainText("Added as Exhibit 2", { timeout: 30_000 });
  if (process.env.CLIP_SHOT) await clip.screenshot({ path: process.env.CLIP_SHOT });

  const made = await page.evaluate(() => {
    const ex = CaseDocs.exhibits(caseData)[1];
    return { id: ex.id, desc: ex.description, clipOf: ex.clipOf, media: ex.pages[0].media, original: !!ex.pages[0].original?.id,
      segs: ex.pages[0].transcript ? ex.pages[0].transcript.segments.map(s => [s.start, s.text]) : null };
  });
  expect(made.desc).toMatch(/^Clip of Exhibit 1, 0:02–0:05/);
  expect(made.clipOf).toMatchObject({ exhibitId: "Exhibit 1", fileName: "call.wav", start: 2, end: 5, captioned: true });
  expect(made.clipOf.certificate).toContain("is an excerpt of Exhibit 1 (file \"call.wav\"), from 0:02 to 0:05");
  expect(made.clipOf.certificate).toMatch(/source recording has the SHA-256 hash [0-9a-f]{64}/);
  expect(made.clipOf.certificate).toMatch(/clip has the SHA-256 hash [0-9a-f]{64}/);
  expect(made.media.kind).toBe("video");
  expect(made.original).toBe(true);
  expect(made.segs.length).toBeGreaterThan(0);
  expect(made.segs[0][0]).toBe(0);

  const [download] = await Promise.all([page.waitForEvent("download"), clip.getByRole("button", { name: "Certificate" }).click()]);
  expect(require("fs").readFileSync(await download.path(), "utf8")).toContain("CERTIFICATE OF EXCERPT");

  // The agent tool calls the same function
  await page.keyboard.press("Escape");
  const out = await page.evaluate(() => AgentTools.get("clip_recording").run({ exhibit: "Exhibit 1", start: "0:00", end: "0:02" },
    { inPool: false, claimEdit: () => null, fail: e => ({ error: e }) }));
  expect(out.result.exhibit).toBe("Exhibit 3");
  const bad = await page.evaluate(() => AgentTools.get("clip_recording").run({ exhibit: "Exhibit 1", start: "0:09", end: "0:03" },
    { inPool: false, claimEdit: () => null, fail: e => ({ error: e }) }));
  expect(bad.error).toContain("after the start");
});
