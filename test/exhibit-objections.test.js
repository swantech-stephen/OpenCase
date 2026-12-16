const test = require("node:test");
const assert = require("node:assert");
const X = require("../modules/exhibit-objections");

const caseWith = extra => ({ partyRole: "PLAINTIFF", timeline: [], documents: [
  { id: "Exhibit 1", uid: "u1", tags: ["exhibit"], name: "texts.png", userDescription: "Text messages with Bob", pages: [{ rawText: "hi" }] },
  { id: "Exhibit 2", uid: "u2", tags: ["exhibit"], name: "invoice.pdf", userDescription: "Invoice", pages: [{ rawText: "Total" }] }
], ...extra });

test("parses a pasted exhibit list in the usual shapes", () => {
  const got = X.parseList("DEFENDANT'S EXHIBIT LIST\nD-1 Photo of the fence\nExhibit 2: Email dated March 3\n3. Invoice\n\nD-4\tText messages\nA note with no number");
  assert.deepEqual(got.map(g => g.label), ["D-1", "2", "3", "D-4", "5"]);
  assert.strictEqual(got[1].description, "Email dated March 3");
  assert.strictEqual(got[4].description, "A note with no number");
});

test("add skips a label already listed; remove and setObjection work by id or label", () => {
  const c = caseWith();
  const added = X.add(c, [{ label: "D-1", description: "Photo" }, { label: "d-1", description: "dupe" }, { label: "D-2", description: "Email" }]);
  assert.deepEqual(added.map(a => a.id), ["TX1", "TX2"]);
  assert.ok(X.setObjection(c, "D-2", "hearsay", { on: true, reason: "Their own email" }));
  assert.strictEqual(X.setObjection(c, "D-9", "hearsay", { on: true }), null);
  assert.strictEqual(X.setObjection(c, "D-2", "bogus", { on: true }), null);
  assert.deepEqual(X.chosen(c, c.theirExhibits[1]).map(o => o.ground), ["hearsay"]);
  X.setObjection(c, "TX2", "hearsay", { on: false });
  assert.strictEqual(c.theirExhibits[1].objections.hearsay.reason, "Their own email");
  assert.ok(X.remove(c, "TX1"));
  assert.strictEqual(X.list(c).length, 1);
});

test("suggestions: messages get authentication and hearsay as strong; not produced flagged from the production log", () => {
  const c = caseWith({ theirProductions: [{ id: "p1", date: "2025-01-01", label: "First", keys: ["u2"] }] });
  X.add(c, [{ label: "D-1", description: "Texts", key: "u1" }, { label: "D-2", description: "Invoice", key: "u2" }, { label: "D-3", description: "Photo of the yard" }]);
  const [a, b, d] = X.list(c);
  const s1 = X.suggest(c, a);
  assert.deepEqual(s1.filter(s => s.strength === "strong").map(s => s.ground), ["notProduced", "auth", "hearsay"]);
  assert.strictEqual(X.produced(c, a), false);
  assert.strictEqual(X.produced(c, b), true);
  assert.ok(!X.suggest(c, b).some(s => s.ground === "notProduced"));
  assert.strictEqual(X.suggest(c, b).find(s => s.ground === "hearsay").strength, "consider");
  assert.strictEqual(X.produced(c, d), null);
  assert.strictEqual(X.suggest(c, d)[0].ground, "notProduced"); // not linked: asked to link it
  assert.ok(X.suggest(c, d).every(s => s.plain && s.label));
  assert.match(X.suggest(c, d).find(s => s.ground === "auth").cite, /your court's version of Fed\. R\. Evid\. 901/);
});

test("Georgia rules, the summary, written objections and the limine focus", () => {
  const c = caseWith({ jurisdiction: "GA", caseInfo: { jurisdiction: "GA" } });
  X.add(c, [{ label: "D-1", description: "Texts <b>", key: "u1" }, { label: "D-2", description: "Invoice" }]);
  assert.match(X.bodyHtml(c), /To complete: no objections/);
  X.setObjection(c, "D-1", "auth", { on: true, reason: "No witness can identify the number." });
  X.setObjection(c, "D-1", "hearsay", { on: true });
  assert.deepEqual(X.summary(c), { exhibits: 2, objected: 1, objections: 2, notProduced: 0 });
  const html = X.bodyHtml(c, { we: "Plaintiff", they: "Defendant" });
  assert.match(html, /Defendant's Exhibit D-1<\/strong>: Texts &lt;b&gt;/);
  assert.match(html, /Objection: Authentication \([^)]*901[^)]*\)\. No witness can identify the number\./);
  assert.match(html, /Objection: Hearsay \(O\.C\.G\.A\. § 24-8-802\)\. \[To complete: the reason\.\]/);
  assert.ok(!/D-2/.test(html));
  assert.match(X.limineFocus(c), /Their Exhibit D-1 \(Texts <b>\): Authentication, because No witness/);
});
