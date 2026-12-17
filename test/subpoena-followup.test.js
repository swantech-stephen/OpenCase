const test = require("node:test");
const assert = require("node:assert");
const Sp = require("../modules/subpoenas");
const F = require("../modules/subpoena-followup");

const mk = () => {
  const c = { caseInfo: { plaintiff: "Jane Doe", defendant: "Acme LLC", caseNumber: "1:26-cv-1" }, service: [{ id: "SV1", on: "2027-01-04" }] };
  const { subpoena } = Sp.add(c, { recipient: "First Bank", address: "1 Main St", kind: "documents", items: "Statements 2025\nWire records", dueOn: "2027-01-25" });
  subpoena.serviceId = "SV1";
  return { c, s: subpoena };
};

test("ignored subpoena: steps, letter and motion (#759)", () => {
  const { c, s } = mk();
  assert.equal(F.plan(c, s.id, { today: "2027-01-20" }).state, "waiting");
  const p = F.plan(c, s.id, { today: "2027-02-01" });
  assert.equal(p.state, "ignored");
  assert.deepEqual(p.missing, ["Statements 2025", "Wire records"]);
  assert.deepEqual(p.steps.map(x => x.id), ["letter", "confer", "motion", "order"]);
  assert.ok(p.warnings.some(w => /No notice to the other parties/.test(w)));
  assert.ok(p.warnings.some(w => /legal advice/.test(w)));
  assert.equal(F.needing(c, { today: "2027-02-01" }).length, 1);
  const letter = F.letterHtml(c, s.id, { sender: "Jane Doe", by: "2027-02-15" });
  assert.match(letter, /haven't received a response/);
  assert.match(letter, /<li>Wire records<\/li>/);
  assert.match(letter, /February 15, 2027/);
  F.set(c, s.id, { letterOn: "2027-02-02", conferredOn: "2027-02-05" });
  const m = F.motionHtml(c, s.id, { party: "Plaintiff" });
  assert.match(m, /45\(d\)\(2\)\(B\)\(i\)/);
  assert.match(m, /has not responded/);
  assert.match(m, /letter dated February 2, 2027 and by conferring on February 5, 2027/);
  assert.match(m, /served on First Bank as well as the parties/);
  assert.match(F.set(c, s.id, { motionOn: "Feb 3" }).error, /YYYY-MM-DD/);
  F.set(c, s.id, { motionOn: "2027-02-10", orderOn: "2027-03-01" });
  const o = F.plan(c, s.id, { today: "2027-03-20" });
  assert.equal(o.state, "ordered");
  assert.ok(o.warnings.some(w => /contempt.*45\(g\)/.test(w)));
});

test("objections and partial production", () => {
  const { c, s } = mk();
  Sp.edit(c, s.id, { objections: "Overbroad and confidential." });
  F.set(c, s.id, { objectedOn: "2027-01-30", theirAnswer: "Overbroad and confidential." });
  const p = F.plan(c, s.id, { today: "2027-02-01" });
  assert.equal(p.state, "objected");
  assert.ok(p.warnings.some(w => /after 2027-01-18/.test(w)), "objections past 14 days after service");
  assert.ok(p.warnings.some(w => /significant expense/.test(w)));
  assert.match(F.motionHtml(c, s.id), /served objections on January 30, 2027, stating: “Overbroad/);
  assert.ok(F.plan(c, s.id, { law: "GA" }).warnings.some(w => /9-11-34\(c\)/.test(w)));

  const b = mk();
  b.s.produced = ["e1"];
  assert.equal(F.plan(b.c, b.s.id, { today: "2027-02-01" }).state, "none");
  F.set(b.c, b.s.id, { missing: "- Wire records" });
  const q = F.plan(b.c, b.s.id, { today: "2027-02-01" });
  assert.equal(q.state, "partial");
  assert.deepEqual(q.missing, ["Wire records"]);
  assert.match(F.letterHtml(b.c, b.s.id), /Thank you for what you sent/);
});
