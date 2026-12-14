const test = require("node:test");
const assert = require("node:assert/strict");
const C = require("../modules/av-clip");

const T = { segments: [
  { start: 0, end: 3, text: "Did you get the invoice?", speaker: "S1" },
  { start: 3, end: 8, text: "Yes, I got it on March 3rd.", speaker: "S2" },
  { start: 8, end: 8, text: "And I'm not paying it.", speaker: "S2" },
  { start: 20, end: 25, text: "Later line.", speaker: "S1" }
], speakers: { S2: "Mr. Jones" } };

test("clock and parseClock round-trip, and range checks the times", () => {
  assert.equal(C.clock(65.4), "1:05");
  assert.equal(C.clock(3725), "1:02:05");
  assert.equal(C.parseClock("1:05"), 65);
  assert.equal(C.parseClock("1:02:05"), 3725);
  assert.equal(C.parseClock("12.5"), 12.5);
  assert.equal(C.parseClock("abc"), null);
  assert.deepEqual(C.range(2, 9, 30), { start: 2, end: 9 });
  assert.deepEqual(C.range(2, 99, 30), { start: 2, end: 30 });
  assert.match(C.range(9, 2, 30).error, /after the start/);
  assert.match(C.range(40, 50, 30).error, /only 0:30 long/);
  assert.match(C.range(0, 700, null).error, /10 minutes/);
});

test("captions keep the lines inside the clip, shifted to start at 0:00, with speaker names", () => {
  const caps = C.captions(T, 2, 10);
  assert.deepEqual(caps.map(c => c.text), ["Speaker 1: Did you get the invoice?", "Mr. Jones: Yes, I got it on March 3rd.", "Mr. Jones: And I'm not paying it."]);
  assert.deepEqual([caps[0].from, caps[0].to], [0, 1]);
  assert.deepEqual([caps[1].from, caps[1].to], [1, 6]);
  assert.deepEqual([caps[2].from, caps[2].to], [6, 8], "a line with no end shows until the clip ends");
  assert.equal(C.captionAt(caps, 3), "Mr. Jones: Yes, I got it on March 3rd.");
  assert.equal(C.captionAt(caps, 9), "");
  assert.match(C.toSrt(caps), /^1\n00:00:00,000 --> 00:00:01,000\nSpeaker 1: Did you get the invoice\?\n/);
  assert.match(C.toVtt(caps), /^WEBVTT\n\n00:00:00\.000 --> 00:00:01\.000/);
});

test("file name and certificate name the source, checksums and times", () => {
  assert.equal(C.fileName("Exhibit 7", 65, 95), "Exhibit 7 clip 1m05s-1m35s.webm");
  const src = C.source({ exhibitId: "Exhibit 7", fileName: "call.wav", sha256: "abc123", start: 65, end: 95, captioned: true, createdAt: "2026-12-13T10:00:00Z" });
  const cert = C.certificate(src, { clipName: "Exhibit 7 clip.webm", clipSha256: "def456", clipExhibitId: "Exhibit 9" });
  assert.match(cert, /Exhibit 9 \(file "Exhibit 7 clip\.webm"\) is an excerpt of Exhibit 7 \(file "call\.wav"\), from 1:05 to 1:35 \(0:30 long\)/);
  assert.match(cert, /source recording has the SHA-256 hash abc123/);
  assert.match(cert, /clip has the SHA-256 hash def456/);
  assert.match(cert, /captions are an aid/);
  assert.match(cert, /made on 2026-12-13/);
});
