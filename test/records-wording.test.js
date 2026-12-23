// RecordsWording (#1380): the words a records matter's windows show in place of a lawsuit's
const test = require("node:test");
const assert = require("node:assert/strict");
const W = require("../modules/records-wording");

test("the word exhibit becomes document, keeping its case, number and article", () => {
  assert.strictEqual(W.lookup("Pick an exhibit"), "Pick a document");
  assert.strictEqual(W.lookup("An exhibit was added"), "A document was added");
  assert.strictEqual(W.lookup("Exhibit 3 (looks like a lease)"), "Document 3 (looks like a lease)");
  assert.strictEqual(W.lookup("Find in exhibits"), "Find in documents");
  assert.strictEqual(W.lookup("EXHIBITS"), "DOCUMENTS");
  assert.strictEqual(W.lookup("Exhibit 1 \u00b7 The fall feed receipt."), "Document 1 \u00b7 The fall feed receipt.");
});

test("text that reads the same comes back as null, and other words are left alone", () => {
  for (const t of ["Money", "", "   ", null, "The exhibition opens Friday", "Bail is usually held until the case ends."]) assert.strictEqual(W.lookup(t), null);
});

test("whole sentences and parts of paragraphs are swapped only when listed", () => {
  assert.strictEqual(W.lookup("  Your case \n"), "Your records");
  assert.strictEqual(W.lookup("Earlier versions of this case in this browser."), "Earlier versions of these records in this browser.");
  assert.strictEqual(W.lookup("What your answers added. Nothing goes into the case until you add it."), "What your answers added. Nothing goes into your records until you add it.");
  assert.strictEqual(W.lookup("No comments yet. Use the comment button on an exhibit, chronology fact, claim or discovery request."), "No comments yet. Use the comment button on a document or a chronology fact.");
  // The spotlight line has both a fragment and the word
  assert.match(W.lookup("A channel made from this case, for a spare monitor or a TV: an exhibit in the spotlight."), /^A channel made from these records, .* a document in the spotlight\.$/);
});

test("no records wording says case, exhibit or evidence", () => {
  const outs = [...W.SENTENCES.values(), ...W.FRAGMENTS.map(f => f[1])];
  for (const o of outs) assert.doesNotMatch(o, /\b(case|exhibits?|evidence|discovery)\b/i, o);
  for (const [from] of W.FRAGMENTS) assert.ok(from.length >= 20, from);
});

test("html changes only the text between tags", () => {
  assert.strictEqual(W.html('<p>See <a href="#x" data-ref="Exhibit 3">Exhibit 3</a> and an exhibit.</p>'), '<p>See <a href="#x" data-ref="Exhibit 3">Document 3</a> and a document.</p>');
  assert.strictEqual(W.html("<p>Nothing here</p>"), "<p>Nothing here</p>");
  assert.strictEqual(W.html(null), "");
});
