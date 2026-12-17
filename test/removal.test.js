const test = require("node:test");
const assert = require("node:assert");
const Removal = require("../modules/removal");

const base = () => ({ caseInfo: { jurisdiction: "GA", courtType: "Superior Court", county: "Cobb" }, counts: [{ title: "Negligence", description: "Damages for injury" }] });

test("diversity: complete, overlap, amount and the forum defendant", () => {
  const c = base();
  Removal.set(c, { plaintiffStates: "ga", defendantStates: "FL, TX", amount: "$80,000", forumState: "ga" });
  let a = Removal.assess(c);
  assert.deepStrictEqual(a.basis, ["diversity"]);
  assert.strictEqual(a.removable, true);
  Removal.set(c, { defendantStates: "FL, GA" });
  a = Removal.assess(c);
  assert.deepStrictEqual(a.basis, []);
  assert.match(a.notes.join(" "), /Not complete diversity: both sides include GA/);
  Removal.set(c, { plaintiffStates: "AL", defendantStates: "GA", amount: 75000 });
  a = Removal.assess(c);
  assert.deepStrictEqual(a.basis, []);
  Removal.set(c, { amount: 90000 });
  a = Removal.assess(c);
  assert.deepStrictEqual(a.basis, ["diversity"]);
  assert.strictEqual(a.removable, false, "a Georgia defendant can't remove a Georgia case on diversity alone");
});

test("a federal claim makes it removable", () => {
  const c = base();
  c.counts.push({ title: "Violation of 42 U.S.C. § 1983" });
  const a = Removal.assess(c);
  assert.deepStrictEqual(a.basis, ["question"]);
  assert.deepStrictEqual(a.federalClaims.map(x => x.title), ["Violation of 42 U.S.C. § 1983"]);
});

test("dates, remand grounds and deadlines", () => {
  const c = base();
  Removal.set(c, { servedOn: "2026-03-01", plaintiffStates: "GA", defendantStates: "GA", forumState: "GA", amount: 100000 });
  assert.strictEqual(Removal.removeBy(c), "2026-03-31");
  let e = Removal.deadlineEntries(c, { today: "2026-03-10" });
  assert.strictEqual(e[0].id, "removal-window");
  assert.strictEqual(e[0].due, "2026-03-31");
  Removal.set(c, { removedOn: "2026-04-05", consented: false });
  assert.strictEqual(Removal.remandBy(c), "2026-05-05");
  const g = Removal.remandGrounds(c).map(x => x.id);
  assert.deepStrictEqual(g, ["late", "consent", "jurisdiction"]);
  e = Removal.deadlineEntries(c, { today: "2026-04-10" });
  assert.deepStrictEqual(e.map(x => x.id), ["remand-motion"]);
  const html = Removal.motionHtml(c, { grounds: ["late"] });
  assert.match(html, /more than 30 days after service/);
  assert.doesNotMatch(html, /Every properly joined/);
  assert.match(html, /1447\(c\)/);
  assert.ok(Removal.missing(c, { today: "2026-06-01" }).some(m => /ended May 5, 2026/.test(m)));
});

test("switch to federal and back", () => {
  const c = base();
  assert.ok(Removal.switchToFederal(c, { district: "Northern District of Georgia" }).ok);
  assert.strictEqual(c.caseInfo.jurisdiction, "US");
  assert.strictEqual(c.caseInfo.county, "Northern District of Georgia");
  assert.ok(Removal.switchToFederal(c).error);
  assert.ok(Removal.switchBack(c).ok);
  assert.strictEqual(c.caseInfo.jurisdiction, "GA");
  assert.strictEqual(c.caseInfo.county, "Cobb");
  assert.ok(Removal.switchBack(c).error);
});
