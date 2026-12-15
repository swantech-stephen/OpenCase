// Compare two documents (issue #348)
const test = require("node:test");
const assert = require("node:assert");
const D = require("../modules/doc-compare");

const A = [
  { page: 1, text: "ACME LEASE   Page 1\nThe rent is $500 per month,\ndue on the first.\nTenant pays water." },
  { page: 2, text: "ACME LEASE   Page 2\nLate fee is $25. Pets are not allowed in the unit at any time." },
  { page: 3, text: "ACME LEASE   Page 3\nSigned by both parties." }
];
const B = [
  { page: 1, text: "ACME LEASE   Page 1\nThe rent is $650 per month, due on the first." },
  { page: 2, text: "ACME LEASE   Page 2\nPets are not allowed in the unit at any time. Late fee is $25." },
  { page: 3, text: "ACME LEASE   Page 3\nSigned by both parties." }
];

test("finds changed, removed and moved text, with pages, ignoring line breaks and page headers", () => {
  const r = D.compare(A, B);
  const changes = r.hunks.filter(h => h.type !== "same");
  assert.deepStrictEqual(changes.map(h => h.type), ["changed", "removed", "moved", "moved"]);
  assert.deepStrictEqual([changes[0].a.text, changes[0].b.text, changes[0].a.pages, changes[0].b.pages], ["$500", "$650", [1], [1]]);
  assert.strictEqual(changes[1].a.text, "Tenant pays water.");
  assert.deepStrictEqual(changes[2].movedTo, [2]);
  assert.ok(!r.hunks.some(h => /ACME LEASE/.test(h.a.text + h.b.text)), "page headers are left out");
  assert.deepStrictEqual([r.stats.changed, r.stats.removed, r.stats.moved, r.stats.added], [1, 1, 1, 0]);
});

test("identical text and options", () => {
  assert.strictEqual(D.compare(A, A).hunks.filter(h => h.type !== "same").length, 0);
  const x = [{ page: 1, text: "The Tenant shall pay rent." }], y = [{ page: 1, text: "the tenant shall pay rent" }];
  assert.ok(D.compare(x, y).hunks.some(h => h.type !== "same"));
  assert.strictEqual(D.compare(x, y, { ignoreCase: true, ignorePunctuation: true }).hunks.filter(h => h.type !== "same").length, 0);
  assert.strictEqual(D.compare([{ page: 1, text: "“quoted” – dash" }], [{ page: 1, text: '"quoted" - dash' }]).hunks.filter(h => h.type !== "same").length, 0);
});

test("a change becomes a chronology fact citing both pages; the summary is short", () => {
  const r = D.compare(A, B);
  const changes = r.hunks.filter(h => h.type !== "same");
  assert.strictEqual(D.toFact(changes[0], "Exhibit 1", "Exhibit 2"), 'Exhibit 1 says "$500" where Exhibit 2 says "$650". #[Exhibit 1, Pg 1] #[Exhibit 2, Pg 1]');
  assert.match(D.toFact(changes[2], "Exhibit 1", "Exhibit 2"), /#\[Exhibit 1, Pg 2\] #\[Exhibit 2, Pg 2\]$/);
  const s = D.summary(r, "Exhibit 1", "Exhibit 2");
  assert.strictEqual(s.changes.length, 3);
  assert.strictEqual(s.more, 0);
});

test("a long document compares quickly", () => {
  const words = n => Array.from({ length: n }, (_, i) => `word${i}`).join(" ");
  const big = [{ page: 1, text: words(20000) }];
  const edited = [{ page: 1, text: words(20000).replace("word10000", "CHANGED") }];
  const t = Date.now();
  const r = D.compare(big, edited);
  assert.ok(Date.now() - t < 3000);
  assert.strictEqual(r.hunks.filter(h => h.type === "changed").length, 1);
});

test("a moved sentence next to a small change is still shown as moved, and one document's two ranges keep both sides", () => {
  const A = [{ page: 1, text: "Rent is $1,000 per month." }, { page: 2, text: "Pets are not allowed. Smoking is not allowed." }];
  const B = [{ page: 1, text: "Smoking is not allowed. Rent is $1,200 per month." }, { page: 2, text: "Pets are not allowed." }];
  const r = D.compare(A, B);
  assert.strictEqual(r.stats.moved, 1);
  const changed = r.hunks.find(h => h.type === "changed");
  assert.strictEqual(changed.a.text, "$1,000");
  assert.strictEqual(changed.b.text, "$1,200");
  const sum = D.summary(r, "Lease", "Lease");
  assert.ok(sum.changes.every(c => "Lease (first)" in c && "Lease (second)" in c));
});
