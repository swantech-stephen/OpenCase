const test = require("node:test");
const assert = require("node:assert");
const FM = require("../modules/feedback-memory");

test("decisions are kept per feature, the newest wins for the same answer, and old ones roll off", () => {
  const c = {};
  assert.equal(FM.record(c, "nope", { verdict: "accepted", request: "x" }), null);
  assert.equal(FM.record(c, "find-response", { verdict: "maybe", request: "x" }), null);
  FM.record(c, "find-response", { verdict: "rejected", request: "Admit the roof leaked.", answer: "Admitted." });
  FM.record(c, "find-response", { verdict: "accepted", request: "Admit the roof leaked. #[Responses, Pg 2]", answer: "Admitted." });
  assert.deepEqual(c.aiFeedback["find-response"].map(e => e.verdict), ["accepted"]);
  for (let i = 0; i < FM.KEEP + 5; i++) FM.record(c, "check-filings", { verdict: "accepted", request: `Item ${i}`, answer: "ok" });
  assert.equal(c.aiFeedback["check-filings"].length, FM.KEEP);
});

test("the closest accepted and dismissed answers become examples in the system prompt, never the request itself", () => {
  const c = {};
  FM.record(c, "find-response", { verdict: "accepted", request: "Admit that you received Invoice 1042 on March 3.", answer: "Admitted.", page: "Responses, Pg 1", model: "small" });
  FM.record(c, "find-response", { verdict: "accepted", request: "State every witness to the accident.", answer: "John Smith, Mary Jones.", model: "small" });
  FM.record(c, "find-response", { verdict: "rejected", request: "Admit that you received Invoice 1043 on March 9.", answer: "Plaintiff admits.", why: "that's our own response", model: "small" });
  FM.record(c, "find-response", { verdict: "accepted", request: "Admit that you paid Invoice 1042.", answer: "Denied.", model: "big" });

  const ex = FM.examples(c, "find-response", "Admit that you received Invoice 1044 on March 12.", { good: 2, bad: 1 });
  assert.deepEqual(ex.accepted.map(e => e.answer), ["Admitted.", "Denied."]);
  assert.deepEqual(ex.rejected.map(e => e.why), ["that's our own response"]);
  assert.equal(FM.examples(c, "find-response", "Admit that you received Invoice 1042 on March 3.").accepted.some(e => e.answer === "Admitted."), false);

  const msgs = [{ role: "system", content: "Find the response." }, { role: "user", content: "Request" }];
  const out = FM.withExamples(c, "find-response", "Admit that you received Invoice 1044 on March 12.", msgs);
  assert.match(out[0].content, /accepted these answers[\s\S]*"Admitted\." \(Responses, Pg 1\)[\s\S]*Don't make the same mistake[\s\S]*the user said: that's our own response/);
  assert.equal(msgs[0].content, "Find the response.");
  assert.equal(FM.withExamples({}, "find-response", "x", msgs), msgs);

  const s = FM.stats(c);
  assert.deepEqual(s.map(r => [r.model, r.total, r.rate]), [["small", 3, 67], ["big", 1, 100]]);
  FM.clear(c, "find-response");
  assert.deepEqual(FM.stats(c), []);
});
