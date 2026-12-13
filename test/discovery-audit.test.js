const test = require("node:test");
const assert = require("node:assert/strict");
const A = require("../modules/discovery-audit");

// The second interrogatory's heading is mangled ("INTERR0GATORY"), so the rules skip number 2
const PAGES = [
  { rawText: "PLAINTIFF'S FIRST INTERROGATORIES TO DEFENDANT\nINTERROGATORY NO. 1: Identify every person who mowed the lawn in April 2026." },
  { rawText: "INTERR0GATORY N0 2 - State every date on which you inspected the irrigation system and what you found.\nINTERROGATORY NO. 3: Identify each invoice you dispute and why." }
];
const caseWith = (items) => ({
  partyRole: "DEFENDANT",
  documents: [{ id: "Discovery 1", tags: ["discovery"], sourceFile: "rogs.pdf", pages: PAGES }],
  interrogatories: items
});
const item = (id, text) => ({ id, text, response: "", servedBy: "PLAINTIFF", status: "Pending" });

test("audit reports which numbers are in the case and which the rules skipped", () => {
  const data = caseWith([item("a", "Identify every person who mowed the lawn in April 2026.")]);
  const doc = A.findDocument(data, "discovery 1");
  assert.equal(doc.name, "rogs.pdf");
  assert.equal(doc.kind, "discovery");
  assert.equal(A.findDocument(data, "rogs").label, "Discovery 1");
  const report = A.audit(data, doc.doc);
  // The skipped request runs into number 1's text, so number 1 no longer matches the case's copy either
  assert.deepEqual(report.items.map(i => [i.number, i.status]), [[1, "missing"], [3, "missing"]]);
  assert.deepEqual(report.gaps.interrogatories, [{ number: 2, pages: [1, 2] }]);
});

test("addRequest puts a found request in its numbered place and refuses text the document lacks", () => {
  const data = caseWith([
    item("a", "Identify every person who mowed the lawn in April 2026."),
    item("c", "Identify each invoice you dispute and why.")
  ]);
  const doc = A.findDocument(data, "Discovery 1").doc;
  const text = "State every date on which you inspected the irrigation system and what you found.";
  const added = A.addRequest(data, doc, { kind: "interrogatories", number: 2, text }, { newId: () => "b" });
  assert.equal(added.action, "added");
  assert.equal(added.page, 2);
  assert.deepEqual(data.interrogatories.map(i => i.id), ["a", "b", "c"]);
  assert.equal(data.interrogatories[1].servedBy, "PLAINTIFF");

  assert.match(A.addRequest(data, doc, { kind: "interrogatories", number: 2, text }).error, /already has/);
  assert.match(A.addRequest(data, doc, { kind: "interrogatories", number: 4, text: "Describe your damages in detail with every receipt." }).error, /isn't in the document/);
  assert.match(A.addRequest(data, doc, { kind: "bogus", text }).error, /Unknown kind/);
});

test("addRequest fills in a response the case is missing", () => {
  const pages = [{ rawText: "DEFENDANT'S ANSWERS TO PLAINTIFF'S FIRST INTERROGATORIES\nINTERROGATORY NO. 1: Identify your property manager.\nANSWER: Dana Whitfield of Main Street Realty." }];
  const data = { partyRole: "PLAINTIFF", documents: [{ id: "Discovery 1", tags: ["discovery"], pages }], interrogatories: [item("a", "Identify your property manager.")] };
  data.interrogatories[0].servedBy = "PLAINTIFF";
  const doc = data.documents[0];
  assert.equal(A.audit(data, doc).items[0].status, "in case, response missing");
  const out = A.addRequest(data, doc, { kind: "interrogatories", number: 1, text: "Identify your property manager.", response: "Dana Whitfield of Main Street Realty." });
  assert.equal(out.action, "responded");
  assert.equal(data.interrogatories[0].response, "Dana Whitfield of Main Street Realty.");
});

test("readPages stops at the character cap and says where to continue", () => {
  const doc = { pages: [{ rawText: "a".repeat(80) }, { rawText: "b".repeat(80) }, { rawText: "" }] };
  const out = A.readPages(doc, { maxChars: 120 });
  assert.deepEqual(out.pagesRead, [1, 1]);
  assert.match(out.more, /from page 2/);
  assert.match(A.readPages(doc, { from: 3 }).text, /no text on this page/);
});

test("addRequest records the document and page a request (and its response) came from", () => {
  const data = caseWith([]);
  const doc = A.findDocument(data, "Discovery 1").doc;
  const text = "Identify each invoice you dispute and why.";
  A.addRequest(data, doc, { kind: "interrogatories", number: 3, text }, { newId: () => "x", label: "Discovery 1" });
  assert.equal(data.interrogatories[0].requestSource, "Discovery 1, Pg 2");
  assert.equal(data.interrogatories[0].responseSource, undefined);
});
