const test = require("node:test");
const assert = require("node:assert/strict");
const FL = require("../modules/filings-library");

const OLD = { caseInfo: { plaintiff: "Avery Stone", defendant: "Harbor Storage LLC", caseNumber: "2024-CV-0101", county: "Fulton", judge: "Judge Reyes" } };
const NEW = { caseInfo: { plaintiff: "Avery Stone", defendant: "Lakeview Rentals Inc.", caseNumber: "25-CV-9", county: "", judge: "Judge Okafor" } };
const DRAFT = { id: "d1", type: "motion-compel", title: "Motion to Compel Discovery", filed: { at: "2024-06-03" },
  html: `<p class="caption">Avery Stone v. Harbor Storage LLC, Civil Action No. 2024-CV-0101, Fulton County</p><p>Harbor Storage LLC served evasive answers on March 4, 2024 and still owes $1,200.00. Before Judge Reyes.</p>` };

test("an entry remembers the case it came from and its tags", () => {
  const e = FL.entryFrom(DRAFT, OLD, { tags: "Compel, discovery, compel", outcome: "Granted", id: "x", savedAt: "2024-07-01" });
  assert.deepEqual(e.tags, ["compel", "discovery"]);
  assert.equal(e.outcome, "granted");
  assert.equal(e.from.caseNumber, "2024-CV-0101");
  assert.equal(e.filed, "2024-06-03");
  assert.equal(FL.origin(e), "Avery Stone v. Harbor Storage LLC, No. 2024-CV-0101, filed 2024-06-03, granted");
  assert.equal(FL.entryFrom({ html: " " }, OLD), null);
});

test("adapting swaps the old case's details for this case's and marks dates and money", () => {
  const e = FL.entryFrom(DRAFT, OLD, { id: "x" });
  const out = FL.adapt(e, NEW);
  assert.match(out.html, /<mark class="fl-changed" title="Was: Harbor Storage LLC">Lakeview Rentals Inc\.<\/mark> served/);
  assert.match(out.html, /No\. <mark class="fl-changed"[^>]*>25-CV-9<\/mark>/);
  assert.match(out.html, /<mark class="fl-missing"[^>]*>\[county\]<\/mark> County/);
  assert.match(out.html, /<mark class="fl-check"[^>]*>March 4, 2024<\/mark>/);
  assert.match(out.html, /<mark class="fl-check"[^>]*>\$1,200\.00<\/mark>/);
  assert.ok(out.html.includes('<p class="caption">'), "markup is left alone");
  assert.ok(!FL.textOf(out.html).includes("Harbor Storage"));
  assert.deepEqual(out.missing, ["county"]);
  assert.equal(out.checks, 2);
  assert.equal(out.changes.find(c => c.field === "defendant").count, 2);
  // The same plaintiff isn't touched
  assert.ok(!out.changes.some(c => c.field === "plaintiff"));
  assert.equal(FL.unmark(out.html).includes("<mark"), false);
});

test("search ranks title and tag matches, and narrows by type", () => {
  const items = [
    FL.entryFrom(DRAFT, OLD, { id: "a", tags: ["compel"], savedAt: "1" }),
    FL.entryFrom({ type: "motion-limine", title: "Motion in Limine", html: "<p>Exclude the photographs; compel nothing.</p>" }, OLD, { id: "b", savedAt: "2" }),
    FL.entryFrom({ type: "letter", title: "Good faith letter", html: "<p>Rule 37 conference about discovery.</p>" }, OLD, { id: "c", savedAt: "3" })
  ];
  assert.deepEqual(FL.search(items, "motion to compel").map(r => r.entry.id), ["a", "b"]);
  assert.deepEqual(FL.search(items, "", { type: "motion-limine" }).map(r => r.entry.id), ["b"]);
  assert.deepEqual(FL.search(items, "discovery", { tag: "compel" }).map(r => r.entry.id), ["a"]);
  assert.equal(FL.search(items, "zebra").length, 0);
});

test("export and import merge by id, newer wins, and reject other files", () => {
  const a = FL.entryFrom(DRAFT, OLD, { id: "a", savedAt: "2024-01-01" });
  const file = FL.exportFile([{ ...a, title: "Newer", savedAt: "2025-01-01" }, { ...a, id: "b" }]);
  const r = FL.importFile(file, [a]);
  assert.equal(r.added, 1); assert.equal(r.updated, 1);
  assert.equal(r.items.find(e => e.id === "a").title, "Newer");
  assert.ok(FL.importFile("not json", []).error);
  assert.ok(FL.importFile('{"x":1}', []).error);
  assert.equal(FL.add([a], { ...a, title: "Again" }).length, 1);
});
