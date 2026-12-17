const test = require("node:test");
const assert = require("node:assert");
const Venue = require("../modules/venue");

test("federal venue: one-state residence or events; multi-state defendants", () => {
  const c = {};
  Venue.set(c, { current: "Northern District of Georgia", defendants: [{ name: "Acme Inc.", place: "Middle District of Florida", state: "FL", corporation: true }], events: ["Middle District of Florida"] });
  const a = Venue.assess(c, { law: "US" });
  assert.strictEqual(a.currentProper, false);
  assert.strictEqual(a.proper.length, 1);
  assert.strictEqual(a.proper[0].why.length, 2);
  Venue.set(c, { defendants: [{ name: "A", place: "N.D. Ga.", state: "GA" }, { name: "B", place: "S.D.N.Y.", state: "NY" }], events: [] });
  assert.ok(Venue.assess(c, { law: "US" }).multiState);
  assert.strictEqual(Venue.assess(c, { law: "US" }).proper.length, 0);
});

test("Georgia: any defendant's county; waiver warning for a defendant who answered", () => {
  const c = { caseInfo: { defendant: "John Roe; Acme LLC" } };
  const ds = Venue.defendantsFrom(c);
  assert.deepStrictEqual(ds.map(d => d.corporation), [false, true]);
  Venue.set(c, { current: "Fulton County", defendants: [{ ...ds[0], place: "Cobb" }, { ...ds[1], place: "DeKalb County" }], respondedOn: "2026-03-01" });
  const a = Venue.assess(c, { law: "GA" });
  assert.deepStrictEqual(a.proper.map(p => p.place), ["Cobb", "DeKalb County"]);
  assert.strictEqual(a.currentProper, false);
  const w = Venue.warnings(c, { law: "GA", role: "Defendant" });
  assert.ok(w.some(x => /usually waived/.test(x) && /March 1, 2026/.test(x)));
  Venue.set(c, { current: "Cobb County" });
  assert.strictEqual(Venue.assess(c, { law: "GA" }).currentProper, true);
});

test("motions: improper venue and convenience", () => {
  const c = {};
  Venue.set(c, { current: "Fulton County", proposed: "Cobb County", basis: "improper", defendants: [{ name: "John Roe", place: "Cobb County" }] });
  const m = Venue.motionHtml(c, { law: "GA", role: "Defendant" });
  assert.match(m, /Uniform Superior Court Rule 19\.1/);
  assert.match(m, /John Roe resides in Cobb County/);
  Venue.set(c, { basis: "convenience", reasons: ["Three witnesses live in Cobb County."] });
  assert.ok(Venue.warnings(c, { law: "GA" }).some(x => /witnesses/.test(x)));
  assert.match(Venue.motionHtml(c, { law: "US" }), /1404\(a\).*1\. Three witnesses/s);
});
