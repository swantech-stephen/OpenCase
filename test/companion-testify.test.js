// Phone apps and Testify (#1428): which apps' words become a Testify note
const test = require("node:test");
const assert = require("node:assert/strict");

test("what was written in a phone app is a Testify note; a tap with no words, a witness's words and a receipt are not", () => {
  const A = require("../modules/companion-apps");
  assert.equal(A.testifyText({ kind: "call", text: "  She said the check was mailed.  " }), "Call notes: She said the check was mailed.");
  assert.equal(A.testifyText({ kind: "diary", text: "Couldn't lift the baby today." }), "Recovery diary: Couldn't lift the baby today.");
  assert.equal(A.testifyText({ kind: "note", text: "Judge set the next date." }), "Court day: Judge set the next date.");
  assert.equal(A.testifyText({ kind: "call", text: "   " }), "");
  assert.equal(A.testifyText({ kind: "statement", text: "I saw the truck." }), "");
  assert.equal(A.testifyText({ kind: "receipt", text: "Lunch" }), "");
  assert.equal(A.testifyText({ kind: "log", text: "Fed the herd" }), "");   // Quick log makes its own note
  assert.equal(A.testifyText(null), "");
});
