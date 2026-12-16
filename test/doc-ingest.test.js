// The shared reading steps behind every ingest (answer, discovery): page text, chunking, merging what each
// chunk found, and checking quotes against the pages.
const test = require("node:test");
const assert = require("node:assert/strict");
const D = require("../modules/doc-ingest");

test("page text comes from whichever text field a page has; image-only pages need vision", () => {
  assert.equal(D.pageText({ rawText: "a" }), "a");
  assert.equal(D.pageText({ textExtract: "b" }), "b");
  assert.equal(D.pageText(null), "");
  assert.equal(D.needsVision({ imageBase64: "x", rawText: "" }), true);
  assert.equal(D.needsVision({ imageBase64: "x", rawText: "y".repeat(D.MIN_TEXT_CHARS) }), false);
  assert.equal(D.needsVision({ rawText: "" }), false, "no image, nothing to look at");
  assert.deepEqual(D.docPages({ pages: [{ rawText: "one" }, {}] }), [{ page: 1, text: "one" }, { page: 2, text: "" }]);
});

test("chunks keep page order, skip empty pages, and say which pages they hold", () => {
  const pages = [{ page: 1, text: "a".repeat(40) }, { page: 2, text: "" }, { page: 3, text: "b".repeat(40) }, { page: 4, text: "c".repeat(40) }];
  const chunks = D.chunkPages(pages, 90);
  assert.deepEqual(chunks.map(c => [c.pageFrom, c.pageTo]), [[1, 3], [4, 4]]);
  assert.match(chunks[0].text, /^--- ANSWER PAGE 1 ---\na+\n\n--- ANSWER PAGE 3 ---/);
  assert.match(D.chunkPages(pages, 90, { docType: "discovery" })[0].text, /^--- DISCOVERY PAGE 1 ---/);
  assert.deepEqual(D.chunkPages([], 90), []);
});

test("a page too long for one chunk is split at a paragraph or sentence, never losing text", () => {
  const para = "First paragraph sentence one. Sentence two.";
  const text = `${para}\n\n${"Second paragraph words ".repeat(6).trim()}. ${"Third bit ".repeat(5).trim()}.`;
  const chunks = D.chunkPages([{ page: 7, text }], 60);
  assert.ok(chunks.length > 1);
  assert.ok(chunks.every(c => c.pageFrom === 7 && c.pageTo === 7));
  const pieces = chunks.flatMap(c => c.segments.map(s => s.text));
  assert.ok(pieces.every(p => p.length <= 60), pieces.map(p => p.length).join());
  assert.equal(pieces[0], para, "the first cut is at the paragraph break");
  assert.equal(pieces.join(" ").replace(/\s+/g, " "), text.replace(/\s+/g, " "));
  const noSpaces = D.chunkPages([{ page: 1, text: "x".repeat(130) }], 50);
  assert.deepEqual(noSpaces.flatMap(c => c.segments.map(s => s.text.length)), [50, 50, 30]);
});

test("a quote is found despite curly quotes and spacing; a request that runs onto the next page is found by its start", () => {
  const pages = [{ page: 1, text: "Intro" }, { page: 2, text: "Defendant  ‘denies’ the allegations\nof Paragraph 4." }, { page: 3, text: "REQUEST NO. 5: Produce every document relating to the lease of the premises at 12 Oak Street signed in 2024, including" }];
  assert.equal(D.locateQuote("Defendant 'denies' the allegations of Paragraph 4.", pages), 2);
  assert.equal(D.locateQuote("Produce every document relating to the lease of the premises at 12 Oak Street signed in 2024, including drafts and amendments", pages), 3);
  assert.equal(D.locateQuote("short", pages), null, "too short to trust");
  assert.equal(D.locateQuote("Defendant admits everything in the complaint.", pages), null);
});

test("merging discovery chunks: one entry per request, the fuller wording wins, a different one is kept as an alternative", () => {
  const req = (number, text, kind = "rog", extra = {}) => ({ kind, number, text, relatedTimeline: [], relatedCounts: [], ...extra });
  const merged = D.mergeResults([
    { requests: [req(2, "Identify all persons with knowledge of"), req(1, "Produce the lease.", "rfp")], definitions: ["YOU means Defendant."] },
    { requests: [req(2, "Identify all persons with knowledge of the incident.", "rog", { relatedTimeline: [3] }), req(1, "State your name.")], definitions: ["YOU means Defendant."] },
    { requests: [req(1, "Something else entirely.", "rog")] }
  ], { docType: "discovery" });
  assert.deepEqual(merged.requests.map(r => `${r.kind}${r.number}`), ["rog1", "rog2", "rfp1"]);
  assert.equal(merged.requests[1].text, "Identify all persons with knowledge of the incident.");
  assert.deepEqual(merged.requests[1].relatedTimeline, [3]);
  assert.equal(merged.requests[0].alternatives.length, 1);
  assert.deepEqual(merged.definitions, ["YOU means Defendant."]);
});

test("merging answer chunks: a count keeps its first quote and gathers every defense", () => {
  const merged = D.mergeResults([
    { timeline: [{ number: 2, status: "Admitted" }], counts: [{ number: 1, response: "", quote: "", page: null, defenses: ["Waiver"] }], generalDefenses: ["Laches"] },
    { timeline: [{ number: 2, status: "Denied" }, { number: 1, status: "Admitted" }], counts: [{ number: 1, response: "Denied.", quote: "Count I is denied.", page: 4, defenses: ["Estoppel", "Waiver"] }], generalDefenses: ["Laches"] }
  ]);
  assert.deepEqual(merged.timeline.map(t => t.number), [1, 2]);
  assert.equal(merged.timeline[1].alternatives[0].status, "Denied", "a disagreement is kept for review");
  assert.deepEqual(merged.counts[0], { number: 1, response: "Denied.", quote: "Count I is denied.", page: 4, defenses: ["Waiver", "Estoppel"] });
  assert.deepEqual(merged.generalDefenses, ["Laches"]);
});

test("response notes cite the page and quote, and aren't repeated when added again", () => {
  assert.equal(D.responseNote({ page: 3, quote: "Denied." }), 'Answer, Pg 3: "Denied."');
  assert.equal(D.responseNote({}), "Answer");
  const note = D.responseNote({ page: 3, quote: "Denied." });
  assert.equal(D.mergeNote("", note), note);
  assert.equal(D.mergeNote(note, note), note);
  assert.equal(D.mergeNote("Earlier", note), `Earlier | ${note}`);
});

test("a request whose first words end a page isn't matched to a page that merely mentions those words", () => {
  const pages = [{ page: 1, text: "Produce every document relating to the lease, as defined above, is a phrase used below." }, { page: 2, text: "REQUEST 9: Produce every document relating to the lease" }];
  assert.equal(D.locateQuote("Produce every document relating to the lease and its renewals.", pages), 2);
});

test("normalizeResult reads numbers and pages written as labels", () => {
  const DI = require("../modules/doc-ingest");
  const out = DI.normalizeResult({
    timeline: [{ number: "No. 3", status: "Admitted", quote: "Admitted.", page: "Page 2" }, { number: "3.5", status: "Denied", quote: "x", page: 1 }],
    counts: [{ number: "Count 1", response: "Denied", defenses: [], quote: "Denied.", page: 1 }]
  }, { tRefs: [{ number: 3 }], cRefs: [{ number: 1 }], docType: "answer" });
  assert.deepEqual(out.timeline.map(t => [t.number, t.page]), [[3, 2]]);
  assert.deepEqual(out.counts.map(c => c.number), [1]);
});
