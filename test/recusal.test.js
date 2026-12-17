const test = require("node:test");
const assert = require("node:assert");
const Recusal = require("../modules/recusal");

test("Georgia timing: 5 days after learning, 10 days before the hearing, whichever is first", () => {
  const c = {};
  Recusal.set(c, { learnedOn: "2026-05-01", hearingOn: "2026-05-20" });
  assert.strictEqual(Recusal.dueOn(c, { law: "GA" }), "2026-05-06");
  Recusal.set(c, { hearingOn: "2026-05-12" });
  assert.strictEqual(Recusal.dueOn(c, { law: "GA" }), "2026-05-02");
  assert.strictEqual(Recusal.dueOn(c, { law: "US" }), "");
  assert.deepStrictEqual(Recusal.deadlineEntries(c, { law: "GA", today: "2026-05-01" }).map(e => e.due), ["2026-05-02"]);
  assert.ok(Recusal.warnings(c, { law: "GA", today: "2026-05-03" }).some(w => /passed on May 2, 2026/.test(w)));
});

test("warnings: rulings alone, missing sources, delay", () => {
  const c = {};
  Recusal.set(c, { grounds: ["bias", "nonsense"], learnedOn: "2026-01-01" });
  assert.deepStrictEqual(Recusal.state(c).grounds, ["bias"]);
  Recusal.addFact(c, "The judge denied my motion to compel and overruled my objection.", "Order of Feb 2");
  const w = Recusal.warnings(c, { law: "US", today: "2026-03-15" });
  assert.ok(w.some(x => /Liteky/.test(x)));
  assert.ok(w.some(x => /73 days/.test(x)));
  Recusal.set(c, { grounds: ["relationship"], facts: [{ text: "The judge's spouse is a partner at defense counsel's firm." }] });
  const w2 = Recusal.warnings(c, { law: "US", today: "2026-01-05" });
  assert.ok(!w2.some(x => /Liteky/.test(x)));
  assert.ok(w2.some(x => /source for every fact/.test(x)));
});

test("the motion and the affidavit", () => {
  const c = {};
  Recusal.set(c, { judge: "Judge Example", grounds: ["relationship"], learnedOn: "2026-05-01", facts: [{ text: "The judge's spouse is a partner at defense counsel's firm.", source: "State Bar directory" }] });
  const m = Recusal.motionHtml(c, { law: "GA", role: "Plaintiff" });
  assert.match(m, /Uniform Superior Court Rule 25/);
  assert.match(m, /assigned to another judge/);
  const a = Recusal.affidavitHtml(c, { law: "GA", affiant: "Pat Doe" });
  assert.match(a, /2\. The judge&#39;s spouse.*Source: State Bar directory/);
  assert.match(a, /first learned these facts on May 1, 2026/);
  assert.match(a, /CERTIFICATE OF GOOD FAITH/);
  assert.match(Recusal.motionHtml(c, { law: "US" }), /§ 455\(b\)\(5\)/);
});
