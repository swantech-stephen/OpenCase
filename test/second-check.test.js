// Second reading (#453): when two readings of the same request agree, and what is kept when they don't
const test = require("node:test");
const assert = require("node:assert/strict");
const SecondCheck = require("../modules/second-check");

const a = { found: true, response: "Defendant objects as vague. Subject to the objection, denied.", status: "Denied", page: "Discovery 1, Pg 2", reason: "Request No. 2." };

test("settings come from the LM Studio settings, off by default", () => {
  assert.deepEqual(SecondCheck.settings({}), { on: false, model: "" });
  assert.deepEqual(SecondCheck.settings({ config: { lmstudio: { secondCheck: "on", checkModel: " qwen3-8b " } } }), { on: true, model: "qwen3-8b" });
});

test("the same words and status on the same page agree, small differences in punctuation and case aside", () => {
  const b = { ...a, response: "defendant objects as vague; subject to the objection, Denied", page: "Discovery 1, Pg 2" };
  assert.equal(SecondCheck.compare(a, b).agree, true);
  assert.equal(SecondCheck.compare({ found: false }, { found: false }).agree, true);
});

test("a different status, different words, a missing reading or only part of the answer disagree", () => {
  assert.match(SecondCheck.compare(a, { ...a, status: "Admitted" }).why, /Denied or Admitted/);
  assert.equal(SecondCheck.compare(a, { ...a, response: "Admitted that the roof leaked in April." }).agree, false);
  assert.match(SecondCheck.compare(a, { found: false, reason: "Not here" }).why, /found no response/);
  assert.match(SecondCheck.compare({ found: false }, a).why, /first didn't/);
  assert.equal(SecondCheck.compare(a, { ...a, response: "Denied." }).agree, false, "one word out of a long objection isn't the same reading");
});

test("the same words on another page agree only when the quote is word for word", () => {
  assert.equal(SecondCheck.compare(a, { ...a, page: "Discovery 2, Pg 5" }).agree, true);
  const c = SecondCheck.compare(a, { ...a, response: a.response.replace("vague", "vague and ambiguous"), page: "Discovery 2, Pg 5" });
  assert.equal(c.agree, false);
  assert.match(c.why, /different pages/);
});

test("record keeps the other reading, and useOther swaps them", () => {
  const b = { found: true, response: "Admitted.", status: "Admitted", page: "Discovery 1, Pg 3", reason: "No. 2 on page 3." };
  const check = SecondCheck.record(a, b, { model: "qwen3-8b" });
  assert.equal(check.agreed, false);
  assert.deepEqual(check.other, { found: true, response: "Admitted.", status: "Admitted", page: "Discovery 1, Pg 3", reason: "No. 2 on page 3." });
  const picked = SecondCheck.useOther({ ...a, check });
  assert.equal(picked.response, "Admitted.");
  assert.equal(picked.check.picked, true);
  assert.equal(picked.check.other.response, a.response);
  assert.equal(SecondCheck.record(a, { ...a }, {}).other, undefined);
  // Nothing to swap to when the second found nothing
  const none = { ...a, check: SecondCheck.record(a, { found: false, reason: "Not here" }) };
  assert.equal(SecondCheck.useOther(none), none);
});
