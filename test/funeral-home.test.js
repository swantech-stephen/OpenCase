const test = require("node:test");
const assert = require("node:assert");
const F = require("../modules/funeral-home");
const DeadlineRules = require("../modules/deadline-rules");

test("arrangements, Funeral Rule flags and bad input", () => {
  const c = {};
  assert.ok(F.set(c, { home: "Acme Funeral", state: "ga", gpl: "late", statement: "no", flags: { embalming: true, cremationCasket: true } }).record);
  assert.strictEqual(F.read(c).state, "GA");
  assert.ok(F.set(c, { state: "Georgia" }).error);
  assert.ok(F.set(c, { gpl: "maybe" }).error);
  assert.ok(F.set(c, { flags: { hearse: true } }).error);
  assert.ok(F.set(c, { arrangedOn: "Jan 5" }).error);
  assert.ok(F.set(c, { preneed: { trust: "kinda" } }).error);
  F.set(c, { flags: { cremationCasket: false } });
  assert.deepStrictEqual(Object.keys(F.read(c).flags), ["embalming"]);
  const W = F.warnings(c);
  assert.ok(W.some(w => w.includes("453.2(b)(4)")));
  assert.ok(W.some(w => w.includes("itemized statement")));
  assert.ok(W.some(w => w.includes("453.5")));
  assert.ok(!W.some(w => w.includes("453.7")));
  assert.ok(W.pop().includes("not legal advice"));
});

test("charges: over the quote, not chosen, handling fee, the refund total and drafts", () => {
  const c = {};
  F.set(c, { home: "Acme Funeral", deceased: "Pat Doe", handlingFee: "95" });
  assert.ok(F.addItem(c, { charged: 5 }).error);
  const emb = F.addItem(c, { label: "Embalming", charged: "795", wanted: false }).item;
  F.addItem(c, { label: "Casket", quoted: "2,000", charged: "2400" });
  F.addItem(c, { label: "Flowers", charged: "300", cashAdvance: true });
  F.addItem(c, { label: "Basic services fee", quoted: "1500", charged: "1500" });
  const T = F.totals(c);
  assert.strictEqual(T.charged, 79500 + 240000 + 30000 + 150000 + 9500);
  assert.strictEqual(T.over, 40000);
  assert.strictEqual(T.unwanted, 79500);
  const R = F.refundItems(c);
  assert.deepStrictEqual(R.map(r => r.amount), [79500, 40000, 9500]);
  assert.ok(R[0].why.includes("permission for embalming"));
  const W = F.warnings(c);
  assert.ok(W.some(w => w.includes("453.4(b)(1)")));
  assert.ok(W.some(w => w.includes("cash advance")));
  const req = F.requestHtml(c, { name: "Sam" });
  assert.ok(req.includes("General Price List") && req.includes("$1,290.00") && req.includes("Sam"));
  assert.ok(F.complaintHtml(c, { to: "ftc" }).includes("Federal Trade Commission"));
  assert.ok(F.complaintHtml(c).includes("state funeral board"));
  assert.ok(F.updateItem(c, emb.id, { wanted: true }).item);
  assert.strictEqual(F.refundItems(c).length, 2);
  assert.ok(F.updateItem(c, emb.id, { label: "" }).error);
  assert.ok(F.removeItem(c, emb.id).removed);
  assert.ok(F.removeItem(c, emb.id).error);
});

test("preneed and the 30-day follow-up", () => {
  const c = {};
  F.set(c, { home: "Acme", preneed: { paidTo: "Acme", amount: "4000", paidOn: "2019-05-01", trust: "no" }, demandOn: "2026-01-01" });
  assert.ok(F.warnings(c, { today: "2026-01-10" }).some(w => w.includes("Preneed contract: $4,000.00 paid to Acme") && w.includes("if it wasn't")));
  assert.ok(!F.warnings(c, { today: "2026-01-10" }).some(w => w.includes("No refund 30 days")));
  assert.ok(F.warnings(c, { today: "2026-02-01" }).some(w => w.includes("No refund 30 days")));
  assert.ok(F.complaintHtml(c).includes("not held in trust"));
  assert.ok(DeadlineRules.list(c, { now: "2026-01-10" }).some(e => e.id === "fnh-follow" && e.due === "2026-01-31"));
  F.set(c, { refundedOn: "2026-01-20" });
  assert.strictEqual(F.deadlineEntries(c).length, 0);
  assert.ok(!F.warnings(c, { today: "2026-03-01" }).some(w => w.includes("No refund 30 days")));
});
