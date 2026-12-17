const test = require("node:test");
const assert = require("node:assert");
const I = require("../modules/irs-notice");
const DeadlineRules = require("../modules/deadline-rules");

test("record, documents and validation", () => {
  const c = {};
  assert.ok(I.set(c, { notice: "CP9999" }).error);
  assert.ok(I.set(c, { noticeDate: "3/1/2026" }).error);
  I.set(c, { notice: "CP2000", noticeDate: "2026-03-02", taxYear: "2024", amount: "$1,234.56", agree: "part", changed: "the 1099-K counted personal sales" });
  assert.strictEqual(I.read(c).amount, 123456);
  assert.ok(I.addDoc(c, {}).error);
  const { doc } = I.addDoc(c, { what: "Receipts for items sold at a loss" });
  I.addDoc(c, { what: "Bank statement" });
  I.removeDoc(c, doc.id);
  assert.deepStrictEqual(I.read(c).docs.map(x => x.what), ["Bank statement"]);
  assert.ok(I.removeDoc(c, "nope").error);
});

test("dates: printed date wins; deficiency 90 or 150 days; CDP 30; math 60", () => {
  const c = { irsNotice: { notice: "CP2000", noticeDate: "2026-03-02" } };
  assert.deepStrictEqual(I.dates(c), { respondBy: "2026-04-01", respondEstimated: true, petitionBy: "", cdpBy: "", mathBy: "" });
  I.set(c, { responseBy: "2026-04-06" });
  assert.strictEqual(I.dates(c).respondBy, "2026-04-06");
  assert.strictEqual(I.dates(c).respondEstimated, false);
  assert.strictEqual(I.dates({ irsNotice: { notice: "CP3219A", noticeDate: "2026-01-05" } }).petitionBy, "2026-04-05");
  assert.strictEqual(I.dates({ irsNotice: { notice: "CP3219A", noticeDate: "2026-01-05", abroad: true } }).petitionBy, "2026-06-04");
  assert.strictEqual(I.dates({ irsNotice: { notice: "LT11", noticeDate: "2026-01-05" } }).cdpBy, "2026-02-04");
  assert.strictEqual(I.dates({ irsNotice: { notice: "CP12", noticeDate: "2026-01-05" } }).mathBy, "2026-03-06");
});

test("warnings follow the notice", () => {
  const w = n => I.warnings({ irsNotice: n }, { today: "2026-01-10" }).join("\n");
  assert.match(w({}), /gift card/);
  assert.match(w({ notice: "CP3219A", noticeDate: "2026-01-05", responseSentOn: "2026-01-08" }), /2026-04-05.*\$60.*\$50,000[\s\S]*does not stop the Tax Court deadline/);
  assert.match(w({ notice: "LT11", noticeDate: "2026-01-05" }), /Form 12153 by 2026-02-04/);
  assert.match(w({ notice: "LT11", noticeDate: "2026-01-05" }), /877-777-4778/);
  assert.match(w({ notice: "CP14", noticeDate: "2026-01-05" }), /offer in compromise/);
  assert.match(w({ notice: "CP2000", noticeDate: "2026-01-05" }), /not a bill/);
  assert.match(w({ notice: "LT11", noticeDate: "2025-11-01" }), /Past the hearing request date/);
  assert.match(w({}), /Information, not legal or tax advice\./);
});

test("drafts and deadlines", () => {
  const c = { irsNotice: { notice: "CP2000", noticeDate: "2026-03-02", taxYear: "2024", agree: "none", changed: "income <wrong>" } };
  I.addDoc(c, { what: "Corrected 1099" });
  const h = I.responseHtml(c, { name: "Pat", today: "2026-03-10" });
  assert.match(h, /CP2000 dated March 2, 2026; tax year 2024/);
  assert.match(h, /income &lt;wrong&gt;/);
  assert.match(h, /<li>Corrected 1099<\/li>/);
  assert.doesNotMatch(h, /\d{3}-\d{2}-\d{4}/);
  assert.match(I.extensionHtml(c, { today: "2026-03-10" }), /until May 1, 2026/);
  const cdp = { irsNotice: { notice: "LT11", noticeDate: "2026-03-02", plan: "installment" } };
  assert.match(I.cdpHtml(cdp), /Mail by:<\/strong> April 1, 2026/);
  assert.ok(DeadlineRules.list(cdp, { now: "2026-03-03" }).some(d => d.id === "irs-cdp"));
  assert.deepStrictEqual(I.deadlineEntries(c, { today: "2026-03-03" }).map(d => d.id), ["irs-respond"]);
  const def = { irsNotice: { notice: "CP3219A", noticeDate: "2026-03-02", petitionFiledOn: "2026-03-20" } };
  assert.deepStrictEqual(I.deadlineEntries(def, { today: "2026-03-03" }), []);
});
