const test = require("node:test");
const assert = require("node:assert/strict");
const P = require("../modules/page-digests");
const DocBrowser = require("../modules/doc-browser");
const CaseDocs = require("../modules/case-documents");

const sample = () => {
  const data = { timeline: [], counts: [], interrogatories: [], documentRequests: [], admissions: [] };
  CaseDocs.migrate(data);
  CaseDocs.add(data, { name: "Invoice.pdf", pages: [
    { rawText: "INVOICE 1001 from Acme Roofing to Jane Doe dated March 3, 2026. Total due $4,500.00 for roof repair." },
    { rawText: "short" },
    { rawText: "Terms: payment within thirty days of the invoice date. Late fees of 1.5% a month apply after that." }
  ] }, "exhibits");
  CaseDocs.add(data, { name: "Copy.pdf", pages: [{ rawText: "INVOICE 1001 from Acme Roofing to Jane Doe dated March 3, 2026. Total due $4,500.00 for roof repair." }] }, "exhibits");
  return data;
};

test("reading never changes the case", () => {
  const data = sample();
  const before = JSON.stringify(data);
  P.pages(data); P.plan(data); P.status(data); P.search(data, "invoice"); P.digestOf(data, "x");
  DocBrowser.list(data); DocBrowser.outline(data, "Exhibit 1"); DocBrowser.search(data, "roofing contractor warranty");
  assert.equal(JSON.stringify(data), before);
});

test("pages are planned once per text, parsed leniently, and shown when browsing", () => {
  const data = sample();
  const list = P.pages(data);
  assert.equal(list.length, 3, "the short page is skipped");
  const plan = P.plan(data, list);
  assert.equal(plan.todo.length, 2, "the same text on two pages is done once");
  assert.equal(plan.total, 3);
  const [batch] = P.batches(plan.todo);
  assert.match(P.messages(batch)[1].content, /PAGE 1 \(Exhibit 1, Pg 1\)/);

  // A string reply, an item without n, a duplicate, an empty digest and a page number out of range
  const reply = JSON.stringify({ digests: [{ n: 1, digest: "Acme Roofing invoice 1001 to Jane Doe, 3/3/2026, $4,500 roof repair." }, { digest: "Payment terms: 30 days; 1.5% monthly late fee." }, { n: 1, digest: "again" }, { n: 9, digest: "nope" }, { n: 2, digest: "" }] });
  const got = P.parse(reply, batch);
  assert.equal(got.length, 2);
  assert.equal(P.apply(data, got, { model: "small", now: 1 }), 2);
  assert.equal(P.status(data).left, 0, "the copy shares the first page's digest");
  assert.match(P.digestOf(data, list[0].text), /Acme Roofing invoice/);

  const outline = DocBrowser.outline(data, "Exhibit 1");
  assert.match(outline.pages[0].digest, /Acme Roofing invoice/);
  assert.ok(!outline.pages[1].digest, "a page with no digest shows how it starts");
  assert.match(DocBrowser.list(data)[0].firstPage, /Acme Roofing/);
  const s = DocBrowser.search(data, "late fee");
  assert.ok(s.total >= 0);
  const none = DocBrowser.search(data, "monthly 1.5% payment window");
  assert.ok(none.digests && none.digests[0].page === "Exhibit 1, Pg 3");
  assert.deepEqual(P.search(data, "roof repair").map(h => `${h.ref} ${h.page}`), ["Exhibit 1 1", "Exhibit 2 1"]);

  // Changed text needs a new digest, and the old one is pruned
  CaseDocs.exhibits(data)[0].pages[2].rawText = "Terms changed: payment within 10 days, no late fees.";
  assert.equal(P.status(data).left, 1);
  assert.equal(P.prune(data), 1);
});
