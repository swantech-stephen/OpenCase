const test = require("node:test");
const assert = require("node:assert");
const S = require("../modules/student-loans");

test("loans: add, update, remove and totals by kind", () => {
  const c = {};
  const a = S.addLoan(c, { servicer: "Nelnet", kind: "federal", status: "default", balance: "18000" }).loan;
  S.addLoan(c, { servicer: "Lender B", kind: "private", status: "collection", balance: "9000.50", lastPaidOn: "2022-03-01" });
  assert.deepStrictEqual(S.totals(c), { federal: 1800000, private: 900050, other: 0, total: 2700050 });
  assert.ok(!S.updateLoan(c, a.id, { balance: "100" }).error);
  assert.strictEqual(S.totals(c).federal, 10000);
  assert.ok(S.removeLoan(c, a.id).ok);
  assert.strictEqual(S.read(c).loans.length, 1);
  assert.ok(S.addLoan(c, { kind: "federal" }).error);
  assert.ok(S.addLoan(c, { servicer: "X", kind: "both" }).error);
});

test("garnishment hearing window and private loan time limit", () => {
  const c = {}; S.set(c, { state: "TX", awgNoticeOn: "2026-12-10" });
  S.addLoan(c, { servicer: "Lender B", kind: "private", status: "default", lastPaidOn: "2023-05-01" });
  assert.strictEqual(S.dates(c).hearingBy, "2027-01-09");
  const p = S.privateLimits(c)[0];
  assert.strictEqual(p.until, "2027-05-01");
  assert.match(p.cite, /16\.004/);
  const w = S.warnings(c, { today: "2026-12-17" }).join(" ");
  assert.match(w, /ask for a hearing in writing by January 9, 2027/);
  assert.match(w, /prove it owns the loan/);
  assert.deepStrictEqual(S.deadlineEntries(c, { today: "2026-12-17" }).map(e => e.id), ["sl-awg"]);
  S.set(c, { hearingAskedOn: "2026-12-15" });
  assert.deepStrictEqual(S.deadlineEntries(c, { today: "2026-12-17" }), []);
});

test("options toggle and appear in the summary; drafts", () => {
  const c = {};
  S.toggleOption(c, "rehab", true); S.toggleOption(c, "idr");
  assert.deepStrictEqual(S.read(c).options.sort(), ["idr", "rehab"]);
  S.toggleOption(c, "idr");
  assert.deepStrictEqual(S.read(c).options, ["rehab"]);
  assert.ok(S.toggleOption(c, "magic").error);
  assert.match(S.checklistHtml(c), /Loan rehabilitation/);
  assert.match(S.hearingRequestHtml(c), /within 30 days/);
  assert.match(S.recordsRequestHtml(c), /promissory note/);
});

test("lawsuit answer date", () => {
  const c = {}; S.set(c, { suedOn: "2026-12-01", answerDays: 30 });
  assert.strictEqual(S.dates(c).answerBy, "2026-12-31");
  assert.match(S.warnings(c, { today: "2026-12-17" }).join(" "), /Sued over a debt/);
});
