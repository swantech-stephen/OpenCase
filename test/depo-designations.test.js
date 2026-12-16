// Deposition designations (#565): ranges checked against the transcript, merging, rulings, the list and the script
const test = require("node:test");
const assert = require("node:assert/strict");
const DD = require("../modules/depo-designations");
const { DEMO_CASES } = require("../modules/demo-cases");

const sheet = (page, rows) => `${page}\n` + rows.map((r, i) => `${i + 1}   ${r}`).join("\n");
const demo = () => {
  const c = JSON.parse(JSON.stringify(DEMO_CASES.pigs.data));
  c.exhibits = [...(c.exhibits || []), {
    id: "Exhibit 9", deposition: { witness: "Hazel Hedgehog", date: "2026-05-01" },
    pages: [
      { rawText: sheet(41, ["Q. Where were you on April 6?", "A. In my garden on Meadow Lane.", "Q. What did you see?"]) },
      { rawText: sheet(42, ["A. The wolf huffed and", "puffed at the straw house.", "Q. And then?", "A. The straw house fell down.", "Q. Did you call anyone?", "A. No."]) }
    ]
  }];
  return c;
};

test("adds ranges checked against the transcript, and rejects bad ones", () => {
  const c = demo();
  assert.match(DD.add(c, { exhibit: "Exhibit 9", from: "90:1" }).error, /no lines/);
  assert.match(DD.add(c, { exhibit: "Exhibit 1", from: "41:1" }).error, /isn't marked/);
  assert.match(DD.add(c, { exhibit: "Exhibit 9", from: "41" }).error, /page:line/);
  const out = DD.add(c, { exhibit: "exhibit 9", from: "42:2", to: "41:3", purpose: "What she saw" });
  assert.equal(out.entry.from, "41:3");
  assert.equal(out.entry.to, "42:2");
  assert.equal(out.cite, "Hedgehog Dep. 41:3–42:2");
});

test("overlapping and touching ranges from one side merge; the other side's stay apart", () => {
  const c = demo();
  DD.add(c, { exhibit: "Exhibit 9", from: "41:1", to: "41:2", purpose: "Where she was" });
  DD.add(c, { exhibit: "Exhibit 9", from: "41:3", to: "42:1", purpose: "What she saw" });   // touches 41:2 across the page
  DD.add(c, { exhibit: "Exhibit 9", from: "42:1", to: "42:4" });                             // overlaps
  DD.add(c, { exhibit: "Exhibit 9", from: "42:6" });
  DD.add(c, { exhibit: "Exhibit 9", from: "42:5", to: "42:6", by: "theirs", purpose: "Completeness" });
  const ours = DD.merged(c, "Exhibit 9", "ours");
  assert.deepEqual(ours.map(r => [r.from, r.to]), [["41:1", "42:4"], ["42:6", "42:6"]]);
  assert.equal(ours[0].cite, "Hedgehog Dep. 41:1–42:4");
  assert.equal(ours[0].purpose, "Where she was; What she saw");
  assert.match(ours[0].text, /^Q\. Where were you .* fell down\.$/);
  assert.deepEqual(DD.merged(c, "Exhibit 9", "theirs").map(r => [r.from, r.to]), [["42:5", "42:6"]]);
});

test("the reading script runs in transcript order and leaves out sustained objections", () => {
  const c = demo();
  const a = DD.add(c, { exhibit: "Exhibit 9", from: "41:1", to: "41:2" }).entry;
  DD.add(c, { exhibit: "Exhibit 9", from: "42:5", to: "42:6", by: "theirs" });
  const b = DD.add(c, { exhibit: "Exhibit 9", from: "42:3", to: "42:4", objection: "Hearsay" }).entry;
  assert.deepEqual(DD.script(c, "Exhibit 9").map(p => [p.by, p.from]), [["ours", "41:1"], ["ours", "42:3"], ["theirs", "42:5"]]);
  DD.set(c, b.id, { ruling: "sustained" });
  DD.set(c, a.id, { ruling: "bogus" });
  assert.equal(DD.list(c).find(d => d.id === a.id).ruling, "");
  assert.deepEqual(DD.script(c, "Exhibit 9").map(p => p.from), ["41:1", "42:5"]);
  const html = DD.scriptHtml(c, "Exhibit 9", { ours: "Plaintiff", theirs: "Defendant" });
  assert.match(html, /1\. Hedgehog Dep\. 41:1–2<\/strong> \(Plaintiff\)/);
  assert.match(html, /2\. Hedgehog Dep\. 42:5–6<\/strong> \(Defendant\)/);
  assert.doesNotMatch(html, /fell down/);
  assert.ok(DD.remove(c, a.id));
  assert.equal(DD.remove(c, a.id), false);
});

test("the designation list has a table per transcript with objections and rulings", () => {
  const c = demo();
  const e = DD.add(c, { exhibit: "Exhibit 9", from: "42:1", to: "42:2", purpose: "The wolf", objection: "Speculation" }).entry;
  DD.set(c, e.id, { ruling: "overruled" });
  const html = DD.listHtml(c, { caseTitle: "Pigs v. Wolf", party: "Plaintiff" });
  assert.match(html, /DEPOSITION DESIGNATIONS/);
  assert.match(html, /Plaintiff designates/);
  assert.match(html, /Deposition of Hazel Hedgehog, taken 2026-05-01 \(Exhibit 9\)/);
  assert.match(html, /<td>42:1–42:2<\/td><td>A\. The wolf huffed and puffed at the straw house\.<\/td><td>The wolf<\/td><td>Speculation<\/td><td>overruled<\/td>/);
  assert.match(DD.listHtml({}, {}), /None\./);
});
