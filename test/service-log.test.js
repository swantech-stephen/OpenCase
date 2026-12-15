const test = require("node:test");
const assert = require("node:assert");
const S = require("../modules/service-log");

const base = () => ({
  partyRole: "PLAINTIFF",
  caseInfo: { plaintiff: "Ann Lee", defendant: "Bob Ray a/k/a Bobby; Ray Holdings LLC", court: "Superior Court", caseNumber: "25-1" },
  interrogatories: [{ text: "Q1", servedBy: "DEFENDANT" }, { text: "Q2", servedBy: "DEFENDANT", servedOn: "2026-01-02" }, { text: "Our Q", servedBy: "PLAINTIFF" }],
  documentRequests: [], timeline: []
});

test("records are added with ids, cleaned, and need a party", () => {
  const c = base();
  const { entry } = S.add(c, { kind: "complaint", party: " Bob Ray ", method: "personal", on: "2026-01-10T09:00", by: "J. Server", where: "12 Elm St" });
  assert.deepEqual({ id: entry.id, paper: entry.paper, party: entry.party, on: entry.on, direction: entry.direction }, { id: "S1", paper: "Complaint and summons", party: "Bob Ray", on: "2026-01-10", direction: "by-us" });
  assert.equal(S.add(c, { kind: "other", method: "nonsense", party: "X" }).entry.method, "");
  assert.match(S.add(c, { kind: "other" }).error, /who was served/);
  assert.equal(S.edit(c, "S1", { where: "14 Elm St" }).entry.where, "14 Elm St");
  assert.equal(S.remove(c, "S2"), true);
  assert.deepEqual(S.list(c).map(e => e.id), ["S1"]);
});

test("the other side's parties come from the caption, a/k/a names kept as one", () => {
  assert.deepEqual(S.otherParties(base()), ["Bob Ray", "Ray Holdings LLC"]);
  assert.deepEqual(S.otherParties({ ...base(), partyRole: "DEFENDANT" }), ["Ann Lee"]);
});

test("gaps: unserved defendants, papers with no service date, and a complaint served with no proof", () => {
  const c = base();
  let g = S.gaps(c);
  assert.deepEqual(g.filter(x => x.type === "unserved-party").map(x => x.party), ["Bob Ray", "Ray Holdings LLC"]);
  assert.equal(g.find(x => x.type === "their-unrecorded").count, 1);
  assert.equal(g.find(x => x.type === "our-unrecorded").count, 1);
  S.add(c, { kind: "complaint", party: "Bob Ray", method: "personal", on: "2026-01-10" });
  g = S.gaps(c);
  assert.deepEqual(g.filter(x => x.type === "unserved-party").map(x => x.party), ["Ray Holdings LLC"]);
  assert.ok(g.some(x => x.type === "no-proof" && x.id === "S1"));
  S.edit(c, "S1", { proof: "ex-1" });
  assert.ok(!S.gaps(c).some(x => x.type === "no-proof"));
});

test("service on us feeds the deadlines: the complaint's date, and undated discovery of that kind", () => {
  const c = base();
  const { entry } = S.add(c, { kind: "interrogatories", direction: "on-us", party: "Ann Lee", method: "certified", on: "2026-02-01" });
  assert.deepEqual(S.deadlineUpdates(c, entry), { items: [{ kind: "interrogatories", indexes: [0], servedOn: "2026-02-01", method: "mail" }] });
  const ours = S.add(c, { kind: "interrogatories", direction: "by-us", party: "Bob Ray", method: "electronic", on: "2026-02-03" }).entry;
  assert.deepEqual(S.deadlineUpdates(c, ours).items[0].indexes, [2]);
  const complaint = S.add(c, { kind: "complaint", direction: "on-us", party: "Ann Lee", on: "2026-01-05", method: "personal" }).entry;
  assert.equal(S.deadlineUpdates(c, complaint).complaintServedOn, "2026-01-05");
  assert.deepEqual(S.deadlineUpdates(c, { ...complaint, on: "" }), { items: [] });
});

test("the proof of service is filled from the record and escaped", () => {
  const c = base();
  const { entry } = S.add(c, { kind: "complaint", party: "Bob <Ray>", method: "substitute", on: "2026-01-10", by: "J. Server", where: "12 Elm St", proof: "ex-1" });
  const html = S.proofHtml(c, entry, { labelOf: () => "Exhibit 3" });
  assert.match(html, /I, J\. Server, certify that on January 10, 2026 I served a copy of the <strong>Complaint and summons<\/strong> on <strong>Bob &lt;Ray&gt;<\/strong> by leaving a copy at their dwelling/);
  assert.match(html, /at 12 Elm St\./);
  assert.match(html, /attached as Exhibit 3/);
  assert.match(html, /Case No\. 25-1/);
  assert.match(html, /check before you file/);
});

test("the same party means the same words, not a few letters inside a name", () => {
  assert.equal(S.sameParty("Al", "Alan Smith"), false);
  assert.equal(S.sameParty("Ed", "Edward Jones Co."), false);
  assert.equal(S.sameParty("Bo Lee", "Ann Lee"), false);
  assert.equal(S.sameParty("Acme", "Acme Holdings, LLC"), true);
  assert.equal(S.sameParty("Robert Jones", "Robert T. Jones"), true);
  assert.equal(S.sameParty("ACME LLC", "Acme, L.L.C."), true);
});
