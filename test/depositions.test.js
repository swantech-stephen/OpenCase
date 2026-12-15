// Depositions (#128): page:line parsing, citations, search, quotes and outlines
const test = require("node:test");
const assert = require("node:assert");
const D = require("../modules/depositions");
const People = require("../modules/people");
const { DEMO_CASES } = require("../modules/demo-cases");

const sheet = (page, rows) => `${page}\n` + rows.map((r, i) => `${i + 1}   ${r}`).join("\n");
const transcript = () => ({
  id: "Exhibit 9", deposition: { witness: "Hazel Hedgehog", date: "2026-05-01" },
  pages: [
    { rawText: sheet(41, ["Q. Where were you on April 6?", "A. In my garden on Meadow Lane.", "Q. What did you see?"]) },
    { rawText: sheet(42, ["A. The wolf huffed and", "puffed at the straw house.", "Q. And then?", "A. The straw house fell down."]) }
  ]
});

test("transcript lines keep their page:line, and wrapped text joins its line", () => {
  const ls = D.lines(transcript());
  assert.deepStrictEqual(ls.map(l => `${l.page}:${l.line}`), ["41:1", "41:2", "41:3", "42:1", "42:2", "42:3", "42:4"]);
  // "puffed …" has its own number here; a row without one joins the line before it
  const wrapped = D.lines({ pages: [{ rawText: "7\n1  Q. Did you see\nthe wolf?\n2  A. Yes." }] });
  assert.deepStrictEqual(wrapped.map(l => [l.page, l.line, l.text]), [[7, 1, "Q. Did you see the wolf?"], [7, 2, "A. Yes."]]);
  // Without a page number, pages count on
  assert.deepStrictEqual(D.lines({ pages: [{ rawText: "1 a\n2 b" }, { rawText: "1 c" }] }).map(l => l.page), [1, 1, 2]);
});

test("citations, search and quotes", () => {
  const c = JSON.parse(JSON.stringify(DEMO_CASES.pigs.data));
  c.exhibits = [...(c.exhibits || []), transcript()];
  assert.strictEqual(D.cite("Hazel Hedgehog", { page: 42, line: 7 }, { page: 42, line: 19 }), "Hedgehog Dep. 42:7–19");
  assert.strictEqual(D.cite("Hazel Hedgehog", { page: 42, line: 7 }, { page: 43, line: 2 }), "Hedgehog Dep. 42:7–43:2");
  assert.strictEqual(D.cite("Hazel Hedgehog", { page: 42, line: 7 }), "Hedgehog Dep. 42:7");

  const hits = D.search(c, "straw house");
  assert.deepStrictEqual(hits.map(h => h.cite), ["Hedgehog Dep. 42:2", "Hedgehog Dep. 42:4"]);
  assert.deepStrictEqual(D.search(c, "huffed puffed").map(h => h.cite), ["Hedgehog Dep. 42:1"]); // across a line break

  const q = D.quote(c, "exhibit 9", "42:1", "42:4");
  assert.strictEqual(q.cite, "Hedgehog Dep. 42:1–4");
  assert.match(q.text, /^A\. The wolf huffed and puffed .* fell down\.$/);
  assert.deepStrictEqual(q.pdfPages, [2]);
  assert.match(D.chronologyFact(q, { date: "Apr 6, 2026" }).event, /^“A\. The wolf.*” \(Hedgehog Dep\. 42:1–4\) #\[Exhibit 9, Pg 2\]$/);
  assert.match(D.quote(c, "Exhibit 1", "1:1").error, /isn't marked/);
  assert.match(D.quote(c, "Exhibit 9", "90:1").error, /has no lines/);
});

test("outline: denied facts to pin down first, exhibits to mark, discovery and earlier testimony", () => {
  const c = JSON.parse(JSON.stringify(DEMO_CASES.pigs.data));
  c.exhibits = [...(c.exhibits || []), transcript()];
  const { person } = People.add(c, { name: "Ulric Wolfe", role: "Party", aliases: ["Defendant", "wolf"] });
  const s = D.outlineSections(c, person);
  assert.ok(s.facts.length > 0);
  const firstOther = s.facts.findIndex(f => f.status !== "Denied");
  assert.ok(s.facts.slice(firstOther).every(f => f.status !== "Denied"), "denied facts come first");
  assert.ok(s.testimony.some(t => t.cite === "Hedgehog Dep. 42:1"), "Hazel's testimony about the wolf");
  const html = D.outlineHtml(c, person);
  assert.match(html, /Topics from the chronology/);
  assert.match(html, /Hedgehog Dep\. 42:1/);
});

test("several transcript pages on one sheet (a text upload), each restarting at line 1", () => {
  const ls = D.lines({ pages: [{ rawText: "Page 41\n1 Q. One?\n2 A. Yes.\n\n42\n1 Q. Two?\n2\n3 A. No." }] });
  assert.deepStrictEqual(ls.map(l => `${l.page}:${l.line} ${l.text}`), ["41:1 Q. One?", "41:2 A. Yes.", "42:1 Q. Two?", "42:2 ", "42:3 A. No."]);
});

test("the cite uses the surname however the witness's name is written", () => {
  const at = { page: 3, line: 4 };
  for (const name of ["John Smith", "John Smith Jr.", "John Smith, Jr.", "Smith, John", "Smith, Jr., John", "Dr. John Smith III"]) {
    assert.strictEqual(D.cite(name, at), "Smith Dep. 3:4", name);
  }
  assert.strictEqual(D.cite("Van Buren, Martin", at), "Van Buren Dep. 3:4");
  assert.strictEqual(D.cite("Cher", at), "Cher Dep. 3:4");
  assert.strictEqual(D.cite("", at), "Witness Dep. 3:4");
});

test("a line or two OCR dropped doesn't fold the rest of the page into one line", () => {
  const ls = D.lines({ pages: [{ rawText: "12\n1 Q. Where?\n2 A. Home.\n5 Q. When?\n6 A. Noon.\nat lunch" }] });
  assert.deepStrictEqual(ls.map(l => [l.line, l.text]), [[1, "Q. Where?"], [2, "A. Home."], [5, "Q. When?"], [6, "A. Noon. at lunch"]]);
  // A number far ahead is wrapped text, not a line
  const far = D.lines({ pages: [{ rawText: "12\n1 Q. How much?\n2 A. About\n250 dollars." }] });
  assert.deepStrictEqual(far.map(l => [l.line, l.text]), [[1, "Q. How much?"], [2, "A. About 250 dollars."]]);
});
