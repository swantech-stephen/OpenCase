const test = require("node:test");
const assert = require("node:assert");
const R = require("../modules/read-aloud.js");

test("splits plain text into sentences", () => {
  assert.deepStrictEqual(R.sentences("The landlord changed the locks. I was at work! Was that allowed? Yes."),
    ["The landlord changed the locks.", "I was at work!", "Was that allowed?", "Yes."]);
  assert.deepStrictEqual(R.sentences(""), []);
  assert.deepStrictEqual(R.sentences("   \n  "), []);
});

test("legal abbreviations, initials and citations don't end a sentence", () => {
  assert.deepStrictEqual(R.sentences("See Smith v. Jones, 123 F.3d 456 (11th Cir. 1999). Under O.C.G.A. § 9-11-36, the request is admitted. Mr. J. Doe signed it at 3 p.m. on Jan. 4. The court agreed."),
    ["See Smith v. Jones, 123 F.3d 456 (11th Cir. 1999).", "Under O.C.G.A. § 9-11-36, the request is admitted.", "Mr. J. Doe signed it at 3 p.m. on Jan. 4.", "The court agreed."]);
  assert.deepStrictEqual(R.sentences("Request No. 4 asks for the lease. It was produced."), ["Request No. 4 asks for the lease.", "It was produced."]);
  assert.deepStrictEqual(R.sentences('He said "stop." Then he left.'), ['He said "stop."', "Then he left."]);
});

test("paragraphs and list items are their own sentences, and long ones are cut", () => {
  assert.deepStrictEqual(R.sentences("COMPLAINT\n\n1. Plaintiff rents the house\n2. Defendant owns it"), ["COMPLAINT", "1. Plaintiff rents the house", "2. Defendant owns it"]);
  const long = Array.from({ length: 12 }, (_, i) => `the defendant failed to repair item ${i + 1}`).join(", ") + ".";
  const parts = R.sentences(long);
  assert.ok(parts.length >= 2, String(parts.length));
  parts.forEach(p => assert.ok(p.length <= R.MAX_PIECE, p));
  assert.strictEqual(parts.join(" "), long);
});

test("speeds go round", () => {
  assert.strictEqual(R.nextRate(1), 1.25);
  assert.strictEqual(R.nextRate(1.5), 0.75);
  assert.strictEqual(R.nextRate(9), 0.75);
});
