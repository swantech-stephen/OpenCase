const test = require("node:test");
const assert = require("node:assert");
const M = require("../modules/mortgage-servicer");
const DeadlineRules = require("../modules/deadline-rules");

test("errors, letters, validation and business-day clocks", () => {
  const c = {};
  assert.ok(M.set(c, { saleOn: "soon" }).error);
  assert.ok(M.addError(c, { what: " " }).error);
  assert.ok(M.addError(c, { what: "x", kind: "wizard" }).error);
  assert.ok(M.addLetter(c, { type: "noe" }).error, "no errors yet");
  assert.ok(M.addLetter(c, { type: "rfi" }).error, "needs questions");
  M.set(c, { servicer: "Acme Servicing", loanNumber: "123", owner: "Pat Doe", property: "1 Elm St" });
  M.addError(c, { kind: "payment", on: "2027-03-01", what: "March payment not credited", amount: "1,450.00" });
  assert.strictEqual(M.addError(c, { kind: "fees", what: "Late fee for March", amount: "75" }).added.id, "E2");
  assert.strictEqual(M.analysis(c).totalAmount, 152500);
  assert.ok(M.addLetter(c, { type: "noe", errors: ["E9"] }).error);
  // Friday 2027-03-05 received by certified mail: 5 business days -> Fri 3/12, 30 -> Fri 4/16, credit hold 60 days.
  const l = M.addLetter(c, { type: "noe", sentOn: "2027-03-01", receivedOn: "2027-03-05" }).letter;
  assert.deepStrictEqual([l.id, l.errors], ["L1", ["E1", "E2"]]);
  let x = M.letterTimes(c, "L1");
  assert.deepStrictEqual([x.ackDue, x.answerDue, x.creditUntil, x.guessed], ["2027-03-12", "2027-04-16", "2027-05-04", false]);
  M.updateLetter(c, "L1", { extended: true });
  assert.strictEqual(M.letterTimes(c, "L1").answerDue, "2027-05-07");
  // A sale before the answer date moves the answer to the day before the sale.
  M.set(c, { saleOn: "2027-04-01" });
  assert.strictEqual(M.letterTimes(c, "L1").answerDue, "2027-03-31");
  M.set(c, { saleOn: "" });
  // Payoff errors: 7 business days, no extension. Mailed without a delivery date: estimated 5 days after sending.
  M.addError(c, { kind: "payoff", what: "No payoff statement" });
  M.addLetter(c, { type: "noe", errors: ["E3"], sentOn: "2027-06-01", extended: true });
  x = M.letterTimes(c, "L2");
  assert.deepStrictEqual([x.from, x.guessed, x.answerDue, x.creditUntil], ["2027-06-06", true, "2027-06-15", ""]);
  // Who owns my loan: 10 business days.
  M.addLetter(c, { type: "rfi", ownerOnly: true, sentOn: "2027-06-01", method: "online" });
  assert.strictEqual(M.letterTimes(c, "L3").answerDue, "2027-06-15");
  assert.ok(M.updateLetter(c, "L9", {}).error);
  assert.ok(M.updateLetter(c, "L1", { method: "pigeon" }).error);
  M.removeError(c, "E2");
  assert.deepStrictEqual(M.read(c).letters[0].errors, ["E1"]);
});

test("warnings, deadlines and drafts", () => {
  const c = {};
  M.set(c, { servicer: "Acme <Servicing>", loanNumber: "123", owner: "Pat Doe", saleOn: "2027-05-01" });
  M.addError(c, { kind: "insurance", what: "Force-placed insurance though I sent my policy", amount: "900" });
  M.addError(c, { kind: "escrow", what: "Escrow shortage is wrong" });
  M.addLetter(c, { type: "noe", errors: ["E1"], sentOn: "2027-03-01", receivedOn: "2027-03-03", ackOn: "2027-03-08" });
  M.addLetter(c, { type: "rfi", questions: "Full payment history\nEscrow analysis", sentOn: "2027-03-01" });
  const w = M.warnings(c, { today: "2027-04-20" }).join(" ");
  assert.match(w, /foreclosure sale is set/); assert.match(w, /designates/); assert.match(w, /Not in a sent notice yet: E2/);
  assert.match(w, /L1: no answer by 2027-04-14/); assert.match(w, /L2: no acknowledgment/); assert.match(w, /L2: dates count from/);
  assert.match(w, /Information, not legal advice\.$/);
  assert.deepStrictEqual(DeadlineRules.list(c).filter(e => e.kind === "mortgage-servicer").map(e => [e.id, e.due]).sort(),
    [["msv-ack-L2", "2027-03-12"], ["msv-answer-L1", "2027-04-14"], ["msv-answer-L2", "2027-04-16"]]);
  M.updateLetter(c, "L1", { answeredOn: "2027-04-10", answer: "Refunded the premium" });
  assert.ok(!DeadlineRules.list(c).some(e => e.id === "msv-answer-L1"));
  const n = M.noticeHtml(c, "L1", { today: "2027-03-01" });
  assert.match(n, /1024\.35/); assert.match(n, /Acme &lt;Servicing&gt;/); assert.match(n, /\$900\.00/); assert.doesNotMatch(n, /1024\.35\(i\)/);
  assert.strictEqual(M.noticeHtml(c, "L2"), "");
  const r = M.requestHtml(c, "L2", {});
  assert.match(r, /1024\.36/); assert.match(r, /<li>Escrow analysis<\/li>/);
  assert.match(M.cfpbHtml(c, { today: "2027-04-20" }), /answered April 10, 2027: Refunded the premium/);
});
