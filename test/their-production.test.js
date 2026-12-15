const test = require("node:test");
const assert = require("node:assert");
const T = require("../modules/their-production");

const page = (text, file = "prod.pdf") => ({ rawText: text, sourceFile: file, pageLabel: "" });
function sample() {
  return {
    partyRole: "PLAINTIFF",
    caseInfo: {},
    documentRequests: [
      { id: "r1", servedBy: "PLAINTIFF", text: "All invoices.", status: "Produced", response: "See attached.", servedOn: "2026-01-02" },
      { id: "r2", servedBy: "PLAINTIFF", text: "All emails.", status: "Objection", response: "Overbroad.", servedOn: "2026-01-02" },
      { id: "r3", servedBy: "PLAINTIFF", text: "All photos.", status: "", response: "", servedOn: "2026-01-02" },
      { id: "t1", servedBy: "DEFENDANT", text: "Their request.", status: "", response: "" },
      { id: "r4", servedBy: "PLAINTIFF", text: "All contracts.", status: "Produced", response: "Produced.", servedOn: "2026-01-02" }
    ],
    documents: [
      { kind: "exhibit", uid: "a", userDescription: "RFP 1 - invoices", pages: [page("Invoice DEF000001"), page("Invoice DEF000002 page 2")] },
      { kind: "exhibit", uid: "b", userDescription: "Contracts (Request No. 4)", pages: [page("DEF-000010 contract")] },
      { kind: "exhibit", uid: "c", userDescription: "Our own photo", pages: [page("no numbers here")] }
    ]
  };
}

test("Bates numbers and request numbers are read", () => {
  assert.deepStrictEqual(T.batesIn("see DEF000123 and SMITH_0042, Case No 2026").map(b => b.prefix), ["DEF", "SMITH"]);
  assert.strictEqual(T.batesOf({ pages: [page("DEF000003"), page("x DEF000001 y"), page("ABC0001")] }), "DEF000001 – DEF000003");
  assert.strictEqual(T.batesOf({ pages: [page("nothing")] }), "");
  assert.deepStrictEqual(T.requestsInName("RFP 3 - invoices"), [3]);
  assert.deepStrictEqual(T.requestsInName("Responsive to Request Nos. 4-6"), [4, 5, 6]);
  assert.deepStrictEqual(T.requestsInName("photo.jpg"), []);
});

test("a logged production links documents to our requests, and the gaps are flagged", () => {
  const c = sample();
  require("../modules/case-documents").reindex(c);
  const { linked } = T.addProduction(c, { date: "2026-02-15", label: "Defendant's first production", keys: ["a", "b"] });
  assert.deepStrictEqual(Object.keys(linked), ["1", "4"]);
  // Their request (t1) isn't one of ours, so our requests are 1, 2, 3, 4
  assert.deepStrictEqual(T.ourRequests(c).map(r => r.number), [1, 2, 3, 4]);
  const s = T.status(c, { today: "2026-06-01" });
  assert.deepStrictEqual(s.map(r => r.received.map(d => d.bates).join("|")), ["DEF000001 – DEF000002", "", "", "DEF-000010".replace("-", "")]);
  assert.deepStrictEqual(s.map(r => r.issue && r.issue.code), [null, "objection", "overdue", null]);
  // Linking by hand, then unlinking
  T.link(c, 2, ["c"]);
  assert.strictEqual(T.status(c, { today: "2026-06-01" })[1].issue.code, "partial");
  T.link(c, 2, [], { remove: ["c"] });
  assert.strictEqual(T.deficiencies(c, { today: "2026-06-01" }).length, 2);
  // Nothing received for a request they said they produced
  c.documentRequests[0].receivedDocs = [];
  assert.strictEqual(T.status(c, { today: "2026-06-01" })[0].issue.code, "nothing");
  assert.ok(T.removeProduction(c, c.theirProductions[0].id));
  assert.strictEqual(c.theirProductions.length, 0);
});

test("words that look like Bates prefixes (RFP, Case, Box…) aren't read as Bates numbers", () => {
  assert.deepStrictEqual(T.batesIn("RFP 0001, CASE 12345, PO BOX 1234, ZIP 30303, EXHIBIT 0004").length, 0);
  assert.deepStrictEqual(T.batesIn("ACME 0042").map(b => [b.prefix, b.number, b.digits]), [["ACME", 42, 4]]);
  assert.strictEqual(T.batesOf({ pages: [page("ACME0042")] }), "ACME0042", "one page gives one number, not a range");
  assert.strictEqual(T.batesOf(null), "");
});

test("request numbers in a name: ranges, 'through', several at once, and a runaway range is capped", () => {
  assert.deepStrictEqual(T.requestsInName("Req 4 through 6"), [4, 5, 6]);
  assert.deepStrictEqual(T.requestsInName("RFP 2 and RFP 9"), [2, 9]);
  assert.deepStrictEqual(T.requestsInName("Request for Production No. 7"), [7]);
  assert.deepStrictEqual(T.requestsInName("RFP 6-4"), [4, 5, 6], "a backwards range still works");
  assert.ok(T.requestsInName("RFP 1-999").length <= 50);
});

test("linking to a request that isn't ours does nothing; productions can be removed", () => {
  const c = sample();
  require("../modules/case-documents").reindex(c);
  assert.strictEqual(T.link(c, 99, ["a"]), null);
  assert.deepStrictEqual(T.link(c, 3, ["a", "a", "zzz"]).map(d => d.key), ["a"], "a duplicate or unknown key is skipped");
  const { production } = T.addProduction(c, { date: "Feb 15", keys: ["c", "nope"] });
  assert.strictEqual(production.date, "", "a date that isn't ISO is left blank");
  assert.strictEqual(production.label, "Production 1");
  assert.deepStrictEqual(production.keys, ["c"]);
  assert.deepStrictEqual([...T.producedKeys(c)], ["c"]);
  assert.strictEqual(T.removeProduction(c, production.id), true);
  assert.strictEqual(T.removeProduction(c, production.id), false);
  assert.strictEqual(T.producedKeys(c).size, 0);
});

test("a list of request numbers, a range up to 150, and Bates numbers that aren't ZIP codes or words", () => {
  assert.deepStrictEqual(T.requestsInName("RFP Nos. 1, 2 and 5-6"), [1, 2, 5, 6]);
  assert.deepStrictEqual(T.requestsInName("RFPs 3 & 4 - photos 2024"), [3, 4]);
  assert.equal(T.requestsInName("RFP 1 through 99").length, 99);
  const found = s => T.batesIn(s).map(b => b.prefix + b.number);
  assert.deepStrictEqual(found("123 Main St, Atlanta GA 30303"), []);
  assert.deepStrictEqual(found("INVOICE 1042 dated TEXT 2024"), []);
  assert.deepStrictEqual(found("DEF 000123, PLTF-0042, SMITH_0042, ABC 123456"), ["DEF123", "PLTF42", "SMITH42", "ABC123456"]);
});
