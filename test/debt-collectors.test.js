const test = require("node:test");
const assert = require("node:assert");
const D = require("../modules/debt-collectors");
const DeadlineRules = require("../modules/deadline-rules");

test("collectors and contacts validate", () => {
  const c = {};
  assert.match(D.addCollector(c, {}).error, /Which collector/);
  assert.match(D.addCollector(c, { name: "X", amount: "lots" }).error, /Amount/);
  assert.match(D.addCollector(c, { name: "X", noticeReceivedOn: "May 1" }).error, /noticeReceivedOn/);
  const r = D.addCollector(c, { name: "Acme Recovery", account: "4111 2222 3333 9876", amount: "1,250.50", noticeReceivedOn: "2026-05-01" });
  assert.equal(r.collector.account, "9876");
  assert.equal(r.collector.amount, 125050);
  assert.equal(D.disputeBy(r.collector), "2026-05-31");
  assert.match(D.addContact(c, { collectorId: "C9", at: "2026-05-02T10:00" }).error, /collector/);
  assert.match(D.addContact(c, { collectorId: "C1", at: "yesterday" }).error, /date and time/);
  assert.equal(D.addContact(c, { collectorId: "C1", at: "2026-05-02 10:00" }).contact.at, "2026-05-02T10:00");
});

test("flags", () => {
  const c = {};
  D.addCollector(c, { name: "Acme", noticeReceivedOn: "2026-05-01", disputedOn: "2026-05-10", stopSentOn: "2026-06-01" });
  D.addContact(c, { collectorId: "C1", at: "2026-05-03T07:30", how: "call" });
  D.addContact(c, { collectorId: "C1", at: "2026-05-03T21:30", how: "letter" });
  D.addContact(c, { collectorId: "C1", at: "2026-05-04T12:00", who: "family" });
  D.addContact(c, { collectorId: "C1", at: "2026-05-12T12:00" });
  D.addContact(c, { collectorId: "C1", at: "2026-06-02T12:00", how: "letter" });
  D.addContact(c, { collectorId: "C1", at: "2026-06-03T12:00", how: "text" });
  const f = D.flags(c);
  const by = Object.fromEntries(f.map(x => [x.at, x.reasons.join(" | ")]));
  assert.match(by["2026-05-03T07:30"], /before 8am/);
  assert.equal(by["2026-05-03T21:30"], undefined, "letters aren't time-limited");
  assert.match(by["2026-05-04T12:00"], /family member/);
  assert.match(by["2026-05-12T12:00"], /before validation/);
  assert.doesNotMatch(by["2026-06-02T12:00"], /stop request/);
  assert.match(by["2026-06-03T12:00"], /after the written stop request/);
  D.updateCollector(c, "C1", { validatedOn: "2026-05-11" });
  assert.doesNotMatch(D.flags(c).map(x => x.reasons.join()).join(), /before validation/);
});

test("more than 7 calls in 7 days", () => {
  const c = {};
  D.addCollector(c, { name: "Acme" });
  for (let i = 1; i <= 8; i++) D.addContact(c, { collectorId: "C1", at: `2026-05-0${Math.min(i, 7)}T1${i}:00` });
  const f = D.flags(c);
  assert.equal(f.length, 1);
  assert.match(f[0].reasons[0], /Call number 8 in 7 days/);
});

test("warnings, drafts and deadlines", () => {
  const c = {};
  D.addCollector(c, { name: "Acme <Co>", account: "9876", amount: "500", noticeReceivedOn: "2099-01-01", writingOnly: true });
  D.addCollector(c, { name: "Beta", noticeReceivedOn: "2020-01-01" });
  D.addContact(c, { collectorId: "C1", at: "2099-01-02T06:00" });
  const w = D.warnings(c, { today: "2099-01-05" }).join(" | ");
  assert.match(w, /Acme <Co>: dispute in writing by January 31, 2099/);
  assert.match(w, /Beta: the 30-day window ended/);
  assert.match(w, /name the original creditor/);
  assert.match(w, /1 contact flagged[\s\S]*January 2, 2100/);
  const d = D.disputeHtml(c, "C1", { name: "Pat", date: "2099-01-05" });
  assert.match(d, /Acme &lt;Co&gt;/);
  assert.match(d, /within 30 days/);
  assert.match(d, /only in writing/);
  assert.match(D.stopHtml(c, "C1"), /1692c\(c\)/);
  assert.match(D.stopHtml(c, "C1", { writingOnly: true }), /only in writing/);
  assert.match(D.complaintHtml(c), /2099-01-02 06:00[\s\S]*before 8am/);
  assert.equal(D.disputeHtml(c, "C9"), "");
  const e = DeadlineRules.list(c, { now: new Date("2099-01-05T12:00:00Z") }).filter(x => x.kind === "debt-collector");
  assert.deepEqual(e.map(x => x.due), ["2099-01-31"]);
  D.remove(c, "collectors", "C1");
  assert.equal(D.read(c).contacts.length, 0);
});

test("case kind", () => {
  const K = require("../modules/case-kinds");
  assert.equal(K.suggest({ caseInfo: { summary: "a debt collector keeps calling me" } }).id, "collector");
  assert.equal(K.suggest({ caseInfo: { summary: "I was sued over a credit card debt" } }).id, "debt");
});
