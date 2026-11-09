// Run with: npm test
// Audio and video exhibits (issue #3): which files are recordings, and the slip sheet / AI text for them.
const test = require("node:test");
const assert = require("node:assert/strict");
const X = require("../modules/media-exhibit");
const M = require("../modules/exhibit-metadata");

test("kindOf: the MIME type first, then the extension; anything else is not a recording", () => {
  assert.equal(X.kindOf("interview.mp3", ""), "audio");
  assert.equal(X.kindOf("recording", "audio/webm"), "audio");
  assert.equal(X.kindOf("IMG_0042.MOV", ""), "video");
  assert.equal(X.kindOf("cam.webm", "video/webm"), "video");
  assert.equal(X.kindOf("letter.pdf", "application/pdf"), null);
  assert.equal(X.kindOf("photo.jpg", "image/jpeg"), null);
  assert.equal(X.kindOf(undefined, undefined), null);
});

test("the metadata reader recognises the same extensions as the importer", () => {
  for (const ext of X.AUDIO_EXTENSIONS) assert.equal(M.kindOf(`a.${ext}`, ""), "audio", ext);
  for (const ext of X.VIDEO_EXTENSIONS) assert.equal(M.kindOf(`a.${ext}`, ""), "video", ext);
});

test("formatDuration and summary", () => {
  assert.equal(X.formatDuration(0), "0:00");
  assert.equal(X.formatDuration(75.4), "1:15");
  assert.equal(X.formatDuration(3725), "1:02:05");
  assert.equal(X.formatDuration(NaN), "");
  assert.equal(X.formatDuration(null), "");
  assert.equal(X.summary({ kind: "video", duration: 134, width: 1920, height: 1080, size: 48.2 * 1024 * 1024 }),
    "Video recording · 2:14 · 1920 × 1080 · 48.2 MB");
  assert.equal(X.summary({ kind: "audio", duration: null, size: 5000 }), "Audio recording · 5 KB");
  assert.equal(X.summary(undefined), "Audio recording");
});

test("slip sheet lines name the file and include a valid hash only", () => {
  const hash = "a".repeat(64);
  const lines = X.slipSheetLines({ kind: "audio", name: "voicemail.m4a", duration: 42 }, hash);
  assert.equal(lines[0].text, "AUDIO EXHIBIT");
  assert.equal(lines[1].text, "voicemail.m4a");
  assert.ok(lines.some(l => l.text === `SHA-256 ${hash}`));
  assert.equal(lines.at(-1).role, "note");
  assert.ok(!X.slipSheetLines({ kind: "video" }, "not-a-hash").some(l => l.text.startsWith("SHA-256")));
});

test("contextText gives the AI the details and the transcript", () => {
  const page = { sourceFile: "call.mp3", rawText: "  0:05 Landlord: the deposit is gone.  ", media: { kind: "audio", name: "call.mp3", duration: 65 } };
  assert.equal(X.contextText(page), "[Audio recording · 1:05: call.mp3]\nTranscript / notes:\n0:05 Landlord: the deposit is gone.");
  assert.match(X.contextText({ media: { kind: "video", name: "v.mp4" } }), /No transcript has been entered yet\.$/);
});
