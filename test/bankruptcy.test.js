const test = require("node:test");
const assert = require("node:assert");
const B = require("../modules/bankruptcy");
const DeadlineRules = require("../modules/deadline-rules");

test("add, end and validation", () => {
  const c = {};
  assert.match(B.add(c, { filedOn: "2026-05-01" }).error, /Name the party/);
  assert.match(B.add(c, { debtor: "Acme LLC" }).error, /date the bankruptcy was filed/);
  const { filing } = B.add(c, { debtor: "Acme LLC", filedOn: "2026-05-01", chapter: 7, court: "U.S. Bankruptcy Court, N.D. Ga.", number: "26-12345" });
  assert.equal(filing.id, "BK1");
  assert.equal(B.activeStay(c, "2026-05-02").id, "BK1");
  assert.equal(B.activeStay(c, "2026-04-30"), null);
  assert.match(B.end(c, "BK1", { endedOn: "2026-04-01" }).error, /before the filing/);
  B.end(c, "BK1", { endedOn: "2026-06-10", endReason: "relief" });
  assert.equal(B.activeStay(c, "2026-06-11"), null);
  const html = B.noticeBody(c, "BK1", { filer: "Plaintiff Jane Doe" });
  assert.match(html, /Chapter 7/);
  assert.match(html, /Case No\. 26-12345/);
  assert.match(html, /11 U\.S\.C\. § 362\(a\)/);
  const poc = B.proofOfClaim(c, "BK1", 90000);
  assert.match(poc.steps[0], /bar date/);
  assert.equal(poc.amountText, "$900.00");
});

test("deadlines pause during the stay and resume 30 days after it ends, unless later", () => {
  const entry = { id: "x", due: "2026-05-20", steps: [] };
  const c = {};
  B.add(c, { debtor: "Acme LLC", filedOn: "2026-05-01" });
  const paused = B.adjust(entry, c, "2026-05-10");
  assert.equal(paused.paused, true);
  B.end(c, "BK1", { endedOn: "2026-06-10" });
  const moved = B.adjust(entry, c, "2026-06-11");
  assert.equal(moved.due, "2026-07-10");
  assert.equal(moved.originalDue, "2026-05-20");
  assert.match(moved.steps.at(-1), /108\(c\)/);
  assert.equal(B.adjust({ due: "2026-08-01" }, c, "2026-06-11").due, "2026-08-01");
  assert.equal(B.adjust({ due: "2026-04-01" }, c, "2026-06-11").due, "2026-04-01");
});

test("deadline list shows the stay", () => {
  const c = { partyRole: "DEFENDANT", caseInfo: { complaintServedOn: "2026-04-20", jurisdiction: "US" } };
  const before = DeadlineRules.list(c, { now: "2026-05-02" }).find(d => d.id === "answer");
  assert.ok(before.due);
  B.add(c, { debtor: "Us", filedOn: "2026-05-01" });
  const during = DeadlineRules.list(c, { now: "2026-05-02" }).find(d => d.id === "answer");
  assert.equal(during.paused, true);
  assert.equal(during.level, null);
  assert.equal(during.when, "paused (bankruptcy stay)");
});

test("reading never changes the case", () => {
  const B = require("../modules/bankruptcy");
  const c = { caseInfo: {} };
  B.activeStay(c, "2026-01-01");
  B.adjust({ due: "2026-02-01", servedOn: "2026-01-01" }, c, "2026-01-05");
  assert.strictEqual("bankruptcy" in c, false);
});
