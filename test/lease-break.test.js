const test = require("node:test");
const assert = require("node:assert");
const L = require("../modules/lease-break");
const DeadlineRules = require("../modules/deadline-rules");

test("lease fields, validation and the SCRA end date", () => {
  const c = {};
  assert.ok(L.set(c, { leaseEnd: "July" }).error);
  assert.ok(L.set(c, { reason: "bored" }).error);
  assert.ok(L.set(c, { noticeDays: "2.5" }).error);
  assert.ok(L.set(c, { rentDueDay: "31" }).error);
  L.set(c, { rent: "2,000", noticeDays: "60", rentDueDay: "5", reason: "military", state: "wa" });
  const r = L.read(c);
  assert.deepStrictEqual([r.rent, r.noticeDays, r.rentDueDay, r.reason, r.state], [200000, 60, 5, "military", "WA"]);
  assert.strictEqual(L.scraEnd("2026-12-17", 1), "2027-01-31");
  assert.strictEqual(L.scraEnd("2026-12-01", 5), "2027-01-04");
  assert.strictEqual(L.scraEnd("2026-12-05", 5), "2027-02-04", "delivered on the due date: the next one counts");
  assert.strictEqual(L.scraEnd(""), "");
  L.attachProof(c, ["u1", "u1"]);
  assert.deepStrictEqual(L.read(c).proof, ["u1"]);
});

test("rent at stake, warnings, drafts and deadlines", () => {
  const c = {}, today = "2026-12-17";
  L.set(c, { landlord: "Elm Properties", address: "12 Elm St #4", leaseEnd: "2027-07-31", rent: "2000", noticeDays: "30", moveOutOn: "2027-01-31", earlyFee: "4000", reason: "dv", deposit: "1500" });
  let A = L.analysis(c);
  assert.deepStrictEqual([A.noticeBy, A.remaining, A.withRerent], ["2027-01-01", 1190789, 0]);
  L.set(c, { rerentedOn: "2027-03-02", newRent: "1800", landlordClaim: "12000" });
  A = L.analysis(c);
  assert.deepStrictEqual([A.withRerent, A.claimOver], [296710, 1200000 - 296710]);
  const W = L.warnings(c, { today });
  assert.ok(W.some(w => w.startsWith("Many states let a survivor")));
  assert.ok(W.some(w => w.startsWith("Add proof: A protective order")));
  assert.ok(W.some(w => w.startsWith("Send written notice by 2027-01-01 (30 days before moving out): 15 days left.")));
  assert.ok(W.some(w => w.startsWith("The lease's early termination fee ($4,000.00) vs. the rent left ($11,907.89): the fee is less.")));
  assert.ok(W.some(w => w.startsWith("The landlord claims $12,000.00")));
  assert.ok(W.pop().includes("not legal advice"));
  const n = L.noticeHtml(c, { today, label: u => `Ex ${u}` });
  assert.ok(n.includes("survivors") && n.includes("re-rent") && n.includes("Elm Properties"));
  assert.ok(L.inspectionHtml(c, { today }).includes("$1,500.00"));
  assert.ok(L.rerentHtml(c, { today }).includes("credited"));
  L.set(c, { reason: "military", noticeSentOn: "2026-12-17", rerentedOn: "" });
  assert.strictEqual(L.analysis(c).scraEnd, "2027-01-31");
  assert.ok(L.noticeHtml(c, { today }).includes("50 U.S.C. § 3955") && !L.noticeHtml(c, { today }).includes("re-rent the unit"));
  L.set(c, { reason: "job", noticeSentOn: "" });
  const listed = DeadlineRules.list(c, { now: new Date("2026-12-17T12:00:00Z") }).filter(e => e.kind === "lease-break");
  assert.deepStrictEqual(listed.map(e => e.id).sort(), ["lbk-moveout", "lbk-notice", "lbk-rerent"]);
});
