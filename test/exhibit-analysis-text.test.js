// Run with: npm test
const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("../modules/exhibit-analysis-text");

test("re-analyzing the same page replaces its relevance instead of adding a copy", () => {
  let rel = "Core document for the breach claim.";
  rel = T.mergeRelevance(rel, [{ pages: [1], text: "Shows payment on May 1." }], "");
  rel = T.mergeRelevance(rel, [{ pages: [1], text: "Shows payment on May 1, by check." }], "");
  assert.equal(rel, "[Page 1]: Shows payment on May 1, by check.\n\nCore document for the breach claim.");
});

test("a different question on the same page keeps both answers; the same question replaces", () => {
  let rel = "";
  rel = T.mergeRelevance(rel, [{ pages: [1], text: "May 1." }], "When was it paid?");
  rel = T.mergeRelevance(rel, [{ pages: [1], text: "Acme." }], "Who sent it?");
  rel = T.mergeRelevance(rel, [{ pages: [1], text: "May 1, 2026." }], " when was it PAID? ");
  assert.equal(rel, "[Page 1 | when was it PAID?]: May 1, 2026.\n\n[Page 1 | Who sent it?]: Acme.");
});

test("blocks for other pages stay, and blocks fully covered by a wider re-analysis go", () => {
  let rel = T.mergeRelevance("", [{ pages: [1], text: "One." }, { pages: [2], text: "Two." }, { pages: [3], text: "Three." }], "");
  rel = T.mergeRelevance(rel, [{ pages: [1, 2], text: "One and two." }], "");
  assert.equal(rel, "[Page 1 & Page 2]: One and two.\n\n[Page 3]: Three.");
});

test("relevance written before this change (no question in the label) is still recognised", () => {
  const old = "[Page 1]: Old answer.\n\n[Page 1]: Older answer.\n\nOriginal relevance.";
  assert.equal(T.mergeRelevance(old, [{ pages: [1], text: "New." }], ""), "[Page 1]: New.\n\nOriginal relevance.");
});

test("a new block is kept to one paragraph, so the text around it is never mistaken for part of it", () => {
  const rel = T.mergeRelevance("[Page 2]: Two.\n\nOriginal relevance.", [{ pages: [1], text: "Para A.\n\n\nPara B." }], "");
  assert.equal(rel, "[Page 1]: Para A.\nPara B.\n\n[Page 2]: Two.\n\nOriginal relevance.");
  assert.equal(T.mergeRelevance(rel, [{ pages: [2], text: "Replaced." }], ""), "[Page 2]: Replaced.\n\n[Page 1]: Para A.\nPara B.\n\nOriginal relevance.");
});

test("nothing new leaves the relevance as it is", () => {
  assert.equal(T.mergeRelevance("Kept.", [], ""), "Kept.");
  assert.equal(T.mergeRelevance("Kept.", [{ pages: [1], text: "  " }], ""), "Kept.");
});

test("brackets and bars in a question can't break the label", () => {
  assert.equal(T.relevanceLabel([2], "Is [this] a | receipt?"), "[Page 2 | Is this a receipt?]");
  const rel = T.mergeRelevance("", [{ pages: [2], text: "Yes." }], "Is [this] a | receipt?");
  assert.equal(T.mergeRelevance(rel, [{ pages: [2], text: "Yes, dated." }], "Is [this] a | receipt?"), "[Page 2 | Is this a receipt?]: Yes, dated.");
});

test("a targeted description section for the same pages is replaced, others stay", () => {
  let d = "A two-page invoice.";
  d = T.mergeTargetedDescription(d, [1], "[Page 1]: Header and total.");
  d = T.mergeTargetedDescription(d, [2], "[Page 2]: Signature.");
  d = T.mergeTargetedDescription(d, [1], "[Page 1]: Header, total $1,200.\n\nStamped PAID.");
  assert.equal(d, [
    "A two-page invoice.",
    "--- Updated Targeted Re-analysis (Page 2) ---\n[Page 2]: Signature.",
    "--- Updated Targeted Re-analysis (Page 1) ---\n[Page 1]: Header, total $1,200.\n\nStamped PAID."
  ].join("\n\n"));
  assert.equal(T.mergeTargetedDescription("Base.", [1], ""), "Base.");
  assert.equal(T.mergeTargetedDescription("", [3], "x"), "--- Updated Targeted Re-analysis (Page 3) ---\nx");
});
