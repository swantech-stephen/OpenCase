const test = require("node:test");
const assert = require("node:assert");
const AA = require("../modules/ask-again");
const TC = require("../modules/to-check");

const PAGE = "ACME FARMS PAY STUB\nPay date 03/15/2026\nGross pay 1,265.00\nNet pay 980.00\nYTD 1,250.00";
const item = { id: "paystub:S1:gross", label: "Gross pay", shown: "$1,250.00", altShown: "$1,265.00", needles: ["1,250.00"], altNeedles: ["1,265.00"] };

test("the question has only the lines near both values, and which is A depends on the field", () => {
  const q = AA.question(item, PAGE);
  assert.match(q.messages[1].content, /Gross pay 1,265\.00/);
  assert.match(q.messages[1].content, /YTD 1,250\.00/);
  assert.doesNotMatch(q.messages[1].content, /ACME FARMS/);
  assert.deepStrictEqual([...q.order].sort(), ["kept", "other"]);
  const orders = ["a:1:x", "a:1:y", "a:2:x", "b:3:z", "c:4:q"].map(id => AA.question({ ...item, id }, PAGE).order[0]);
  assert.ok(orders.includes("kept") && orders.includes("other"));
  assert.strictEqual(AA.question({ ...item, needles: ["9.99"], altNeedles: ["8.88"] }, PAGE), null);
});

test("an answer is kept only when its value is on the page by the field's name", () => {
  const q = AA.question(item, PAGE);
  const letter = w => (q.order[0] === w ? "A" : "B");
  assert.strictEqual(AA.judge(item, q, { answer: letter("other") }, PAGE), "other");
  assert.strictEqual(AA.judge(item, q, { answer: letter("kept") }, PAGE), null);   // 1,250.00 is on the YTD line
  assert.strictEqual(AA.judge(item, q, { answer: "neither" }, PAGE), null);
  assert.strictEqual(AA.judge(item, q, `"${letter("other").toLowerCase()}."`, PAGE), "other");
  assert.strictEqual(AA.judge(item, q, { answer: "C" }, PAGE), null);
  assert.strictEqual(AA.judge(item, null, { answer: "A" }, PAGE), null);
  assert.ok(AA.grounded("Gross pay\n1,265.00", ["1,265.00"], "Gross pay"));   // the value on the line after its name
});

test("settle puts the other reading in, clears the disagreement and notes it; a new reading asks again", () => {
  const s = { id: "S1", readBy: "model", payDate: "2026-03-15", gross: 125000, net: 98000 };
  TC.setAlt(s, { gross: 126500, net: 99000 }, "text");
  const c = { payStubs: { stubs: [s] } };
  assert.strictEqual(TC.counts(c).disagree, 2);
  const r = TC.settle(c, "paystub:S1:gross", "other");
  assert.deepStrictEqual([r.value, r.was, s.gross, s.readBy], [126500, 125000, 126500, "model"]);
  assert.deepStrictEqual(s.alt, { net: 99000 });
  assert.strictEqual(TC.find(c, "paystub:S1:gross") && TC.all(c).find(x => x.key === "gross").askedAgain, "other");
  assert.strictEqual(TC.settle(c, "paystub:S1:net", "unsure").winner, "unsure");
  assert.deepStrictEqual(s.alt, { net: 99000 });   // still a disagreement, not asked about again
  assert.strictEqual(TC.counts(c).disagree, 1);
  assert.ok(TC.settle(c, "paystub:S1:gross", "kept").error);   // nothing left to settle
  TC.setAlt(s, { net: 97000 }, "text");
  assert.strictEqual(s.askedAgain.net, undefined);
  assert.strictEqual(s.askedAgain.gross, "other");
});

test("score counts settled, wrong and unsettled for the reader bench", () => {
  assert.deepStrictEqual(AA.score([{ winner: "other", truth: "other" }, { winner: "kept", truth: "other" }, { winner: null, truth: "kept" }]), { asked: 3, settled: 1, wrong: 1, unsettled: 1 });
});
