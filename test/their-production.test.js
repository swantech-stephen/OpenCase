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
