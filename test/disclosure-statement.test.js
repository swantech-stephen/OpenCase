const test = require("node:test");
const assert = require("node:assert");
const D = require("../modules/disclosure-statement");

test("guessing entities and splitting parties", () => {
  assert.strictEqual(D.guessEntity("Acme Widgets, Inc."), "corporation");
  assert.strictEqual(D.guessEntity("Blue Sky Holdings LLC"), "llc");
  assert.strictEqual(D.guessEntity("Smith & Jones, LLP"), "partnership");
  assert.strictEqual(D.guessEntity("Fulton County"), "government");
  assert.strictEqual(D.guessEntity("Jane Doe"), "individual");
  assert.deepStrictEqual(D.splitParties("Acme Inc.; Beta LLC and John Roe"), ["Acme Inc.", "Beta LLC", "John Roe"]);
});

test("who must file, warnings and the statement", () => {
  const c = {};
  let w = D.warnings(c, { law: "US", ours: ["Jane Doe"], theirs: ["Acme Inc.", "John Roe"] });
  assert.ok(!w.some(x => /We must file/.test(x)));
  assert.ok(w.some(x => /Acme Inc\. looks like a business/.test(x)));
  assert.ok(!w.some(x => /John Roe/.test(x)));
  D.set(c, { diversity: true });
  w = D.warnings(c, { law: "US", ours: ["Jane Doe"], theirs: ["Acme Inc.", "John Roe"] });
  assert.ok(w.some(x => /We must file/.test(x)));
  assert.ok(w.some(x => /even a person/.test(x)));
  assert.ok(w.some(x => /John Roe looks like a person in a diversity case/.test(x)));
  D.set(c, { theirFiled: { name: "Acme Inc.", on: "2027-01-01" }, citizenship: "Georgia" });
  assert.ok(!D.warnings(c, { law: "US", ours: ["Jane Doe"], theirs: ["Acme Inc."] }).some(x => /Acme/.test(x)));
  assert.match(D.bodyHtml(c, { party: "Plaintiff Jane Doe", opts: { ours: ["Jane Doe"] } }), /Plaintiff Jane Doe is a citizen of Georgia/);
  assert.match(D.warnings(c, { law: "GA" })[0], /State courts generally don't require/);

  const llc = {};
  D.set(llc, { entity: "llc", diversity: true, members: "Ann Lee, Florida\nBob Kim: Texas" });
  assert.deepStrictEqual(llc.disclosure.members, [{ name: "Ann Lee", citizenship: "Florida" }, { name: "Bob Kim", citizenship: "Texas" }]);
  const h = D.bodyHtml(llc, { party: "Defendant Beta LLC" });
  assert.match(h, /Parent corporations: none/);
  assert.match(h, /Ann Lee, a citizen of Florida/);
});
