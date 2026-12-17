const test = require("node:test");
const assert = require("node:assert");
const CaseKinds = require("../modules/case-kinds");

test("every kind names a tool and an open function, ids are unique", () => {
  const ids = CaseKinds.list().map(k => k.id);
  assert.equal(new Set(ids).size, ids.length);
  CaseKinds.list().forEach(k => { assert.ok(k.tool); assert.match(k.open, /^open[A-Z]/); });
});

test("data a tool already holds wins over words", () => {
  const c = { wageClaim: { employer: "Acme", weeks: [] }, counts: [{ title: "Breach of the lease" }] };
  assert.equal(CaseKinds.suggest(c).id, "wages");
  assert.equal(CaseKinds.suggest({ creditDisputes: { items: [{ id: "I1" }] } }).id, "credit");
  assert.equal(CaseKinds.suggest({ securityDeposit: {} }), null, "an empty record doesn't count");
});

test("small claims flag and words in the claims", () => {
  assert.equal(CaseKinds.suggest({ caseInfo: { smallClaims: { on: true } } }).id, "small-claims");
  const g = CaseKinds.suggest({ counts: [{ title: "Retaliation under Title VII" }] });
  assert.equal(g.id, "discrimination");
  assert.match(g.reason, /retaliat/);
  assert.equal(CaseKinds.suggest({ caseInfo: {} }), null);
});

test("set stores, clears and rejects unknown kinds", () => {
  const c = {};
  assert.equal(CaseKinds.set(c, "eviction"), true);
  assert.equal(CaseKinds.current(c).tool, "Eviction");
  assert.equal(CaseKinds.set(c, "eviction"), false);
  assert.throws(() => CaseKinds.set(c, "space-law"), /Unknown kind/);
  assert.equal(CaseKinds.set(c, ""), true);
  assert.equal(CaseKinds.current(c), null);
});

test("every open function exists in a module", () => {
  const fs = require("fs"), path = require("path");
  const dir = path.join(__dirname, "../modules");
  const src = fs.readdirSync(dir).filter(f => f.startsWith("open-")).map(f => fs.readFileSync(path.join(dir, f), "utf8")).join("\n");
  CaseKinds.list().forEach(k => assert.ok(src.includes(`window.${k.open} = `), k.open));
});

test("words match at the start of a word", () => {
  assert.equal(CaseKinds.suggest({ counts: [{ title: "Breach of a credit card agreement" }] }).id, "debt");
  assert.equal(CaseKinds.suggest({ counts: [{ title: "Breach of warranty on a car" }] }).id, "vehicle");
  assert.equal(CaseKinds.suggest({ counts: [{ title: "Careless conduct" }] }), null);
});
