const test = require("node:test");
const assert = require("node:assert");
const VerdictForm = require("../modules/verdict-form");
const CaseBoard = require("../modules/case-board");

function sample() {
  const c = { counts: [{ id: "c1", title: "Breach of Contract", servedBy: "PLAINTIFF" }, { id: "c2", title: "Fraud", servedBy: "PLAINTIFF" }, { id: "c3", title: "Unpaid invoice", servedBy: "DEFENDANT" }] };
  const b = CaseBoard.boardOf(c);
  b.elements.push({ id: "e1", countKey: "c1", text: "the parties made a contract" }, { id: "e2", countKey: "c1", text: "Defendant broke it." });
  return c;
}
const names = { PLAINTIFF: "Jane Doe", DEFENDANT: "Acme" };

test("general verdict with damages in total and the counterclaim", () => {
  const c = sample();
  const qs = VerdictForm.build(c, { names });
  assert.strictEqual(qs[0].answer, "party");
  assert.deepStrictEqual(qs[0].parties, ["Jane Doe", "Acme"]);
  assert.match(qs[2].text, /Count 3 \(Unpaid invoice\): On this claim, do you find for Acme or for Jane Doe/);
  assert.ok(qs.some(q => /award Jane Doe:/.test(q.text)) && qs.some(q => /award Acme:/.test(q.text)));
  VerdictForm.set(c, { counterclaims: false });
  assert.ok(!VerdictForm.build(c, { names }).some(q => /Acme:/.test(q.text)));
});

test("special verdict, damages per claim, fault, punitive and warnings", () => {
  const c = sample();
  VerdictForm.set(c, { kind: "special", damagesBy: "claim", fault: true, faultParties: ["Acme"], punitive: true });
  const qs = VerdictForm.build(c, { names });
  assert.match(qs[0].text, /Did Jane Doe prove by a preponderance of the evidence that the parties made a contract\?/);
  assert.match(qs[0].skip, /do not answer the remaining questions on Count 1/);
  assert.match(qs[1].text, /that Defendant broke it\?/);
  assert.strictEqual(qs[2].answer, "amount");
  assert.ok(qs.some(q => q.answer === "percent"));
  assert.match(qs[qs.length - 1].text, /clear and convincing/);
  const w = VerdictForm.warnings(c);
  for (const re of [/Count 2, Count 3 have no elements/, /double recovery/, /two or more people/, /Punitive damages usually must be asked/]) assert.ok(w.some(x => re.test(x)), re);
  const h = VerdictForm.html(c, { names });
  assert.match(h, /_______ %/);
  assert.match(h, /Foreperson/);
});

test("written questions", () => {
  const c = sample();
  VerdictForm.set(c, { kind: "questions" });
  assert.ok(VerdictForm.warnings(c).some(x => /key fact questions/.test(x)));
  VerdictForm.set(c, { keyFacts: "Did Acme receive the notice on March 1" });
  assert.ok(VerdictForm.build(c, { names }).some(q => q.text === "Did Acme receive the notice on March 1?"));
});
