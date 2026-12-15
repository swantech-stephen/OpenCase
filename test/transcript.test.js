// Transcripts of recordings (issue #213): Whisper output, speakers, citations to a moment, and the certificate
const test = require("node:test");
const assert = require("node:assert");
const Transcript = require("../modules/transcript");
const ExhibitRef = require("../modules/exhibit-ref");

const whisper = { language: "en", segments: [
  { start: 0.4, end: 3.1, text: " Did you get the invoice?", speaker: "SPEAKER_00" },
  { start: 271.2, end: 275, text: " Yes, and I'm not paying it.", speaker: "SPEAKER_01" }
] };

test("times format and parse both ways", () => {
  assert.strictEqual(Transcript.formatTime(271), "04:31");
  assert.strictEqual(Transcript.formatTime(3725), "1:02:05");
  assert.strictEqual(Transcript.parseTime("04:31"), 271);
  assert.strictEqual(Transcript.parseTime("1:02:05"), 3725);
  assert.deepStrictEqual(Transcript.splitTimeTag("Exhibit 7, 04:31"), { base: "Exhibit 7", time: 271 });
});

test("reads Whisper segments and whisper.cpp offsets", () => {
  const t = Transcript.fromWhisper(whisper, { model: "base", engine: "faster_whisper" });
  assert.strictEqual(t.segments.length, 2);
  assert.strictEqual(t.segments[0].text, "Did you get the invoice?");
  assert.strictEqual(t.language, "en");
  const cpp = Transcript.fromWhisper({ transcription: [{ offsets: { from: 1500, to: 3000 }, text: " Hello" }] });
  assert.deepStrictEqual([cpp.segments[0].start, cpp.segments[0].text], [1.5, "Hello"]);
});

test("speakers are numbered until renamed, and lines cite their moment", () => {
  const t = Transcript.fromWhisper(whisper);
  assert.deepStrictEqual(Transcript.speakerIds(t), ["SPEAKER_00", "SPEAKER_01"]);
  assert.strictEqual(Transcript.speakerName(t, "SPEAKER_01"), "Speaker 2");
  Transcript.renameSpeaker(t, "SPEAKER_01", "Mr. Jones");
  assert.strictEqual(Transcript.lineText(t, t.segments[1]), "[04:31] Mr. Jones: Yes, and I'm not paying it.");
  assert.strictEqual(Transcript.segmentAt(t, 272), 1);
  assert.deepStrictEqual(Transcript.search(t, "paying"), [1]);
  const fact = Transcript.chronologyFact(t, t.segments[1], "Exhibit 7");
  assert.match(fact.event, /Mr\. Jones: “Yes, and I'm not paying it\.” #\[Exhibit 7, 04:31\]/);
});

test("the export ends with a certificate naming the file, hash and model", () => {
  const t = Transcript.fromWhisper(whisper, { model: "base", engine: "faster_whisper" });
  const text = Transcript.exportText(t, { exhibitId: "Exhibit 7", fileName: "call.m4a", sha256: "abc123", duration: 280 });
  assert.match(text, /\[00:00\] Speaker 1: Did you get the invoice\?/);
  assert.match(text, /call\.m4a/);
  assert.match(text, /abc123/);
  assert.match(text, /base/);
});

test("a citation with a time resolves to the recording's page and that second", () => {
  const caseData = { exhibits: [{ id: "Exhibit 1", pages: [{ rawText: "x", media: { kind: "audio" } }] }] };
  const r = ExhibitRef.resolve(caseData, "Exhibit 1, 04:31");
  assert.strictEqual(r.kind, "exhibit");
  assert.strictEqual(r.index, 0);
  assert.strictEqual(r.page, 0);
  assert.strictEqual(r.time, 271);
  assert.strictEqual(ExhibitRef.resolve(caseData, "Exhibit 1").time, undefined);
});

test("the certificate only mentions speaker separation when the transcript has speakers", () => {
  const plain = Transcript.fromWhisper({ segments: [{ start: 0, end: 2, text: "Hello." }] }, { now: new Date("2026-03-02T12:00:00Z") });
  assert.match(Transcript.certificate(plain), /Speakers were not identified\./);
  assert.doesNotMatch(Transcript.certificate(plain), /speaker separation/);
  const two = Transcript.fromWhisper({ segments: [{ start: 0, end: 2, text: "Hi.", speaker: "SPEAKER_00" }, { start: 2, end: 4, text: "Hey.", speaker: "SPEAKER_01" }] });
  assert.match(Transcript.certificate(two), /automatic speaker separation\./);
  Transcript.renameSpeaker(two, "SPEAKER_00", "Landlord");
  assert.match(Transcript.certificate(two), /and then named by the party\./);
  Transcript.renameSpeaker(two, "SPEAKER_00", "");
  assert.doesNotMatch(Transcript.certificate(two), /named by the party/);
});

test("whisper.cpp lines without offsets start at zero instead of being dropped", () => {
  const t = Transcript.fromWhisper({ transcription: [{ text: " One. " }, { offsets: { from: 1500, to: 3000 }, text: "Two." }] });
  assert.deepStrictEqual(t.segments.map(s => [s.start, s.text]), [[0, "One."], [1.5, "Two."]]);
  assert.strictEqual(Transcript.segmentAt(t, 2), 1);
  assert.strictEqual(Transcript.segmentAt(t, 0.5), 0);
});
