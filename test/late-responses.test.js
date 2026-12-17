// Late discovery responses (#645): served after the due date -> objections may be waived, RFAs may stand admitted.
const test = require("node:test");
const assert = require("node:assert");
const Deficiencies = require("../modules/deficiencies");

const make = () => ({
  partyRole: "plaintiff", caseInfo: {},
  interrogatories: [
    { text: "Identify witnesses.", servedBy: "plaintiff", servedOn: "2026-01-02", response: "Defendant objects as overbroad.", respondedOn: "2026-03-01" },
    { text: "State your address.", servedBy: "plaintiff", servedOn: "2026-01-02", response: "123 Main St.", respondedOn: "2026-01-30" }
  ],
  timeline: [{ event: "Admit the contract was signed.", servedBy: "plaintiff", servedOn: "2026-01-02", response: "Denied.", respondedOn: "2026-02-20" }],
  documentRequests: [{ text: "All emails.", servedBy: "plaintiff", servedOn: "2026-01-02", response: "Objection, privileged.", respondedOn: "2026-02-10", extendedTo: "2026-02-15" }]
});

test("flags responses served after the due date, with the rule", () => {
  const late = Deficiencies.late(make(), { law: "US" });
  const labels = late.map(r => r.label);
  assert.deepStrictEqual(labels.sort(), ["Interrog. 1", "RFA 1"].sort());
  const rog = late.find(r => r.kind === "interrogatories");
  assert.strictEqual(rog.late.due, "2026-02-02");
  assert.strictEqual(rog.late.daysLate, 27);
  assert.ok(rog.late.objections);
  assert.match(rog.late.text, /objections may have been waived/);
  assert.match(rog.late.rule, /33\(b\)\(4\)/);
  const rfa = late.find(r => r.kind === "admissions");
  assert.match(rfa.late.text, /may stand admitted/);
});

test("an agreed extension counts, and a timely response is not late", () => {
  const late = Deficiencies.late(make(), { law: "US" });
  assert.ok(!late.some(r => r.kind === "documentRequests"), "served before the extended date");
  assert.ok(!late.some(r => r.label === "Interrog. 2"));
});

test("Georgia uses its own rules", () => {
  const late = Deficiencies.late(make(), { law: "GA" });
  assert.match(late.find(r => r.kind === "admissions").late.rule, /9-11-36/);
  assert.match(late.find(r => r.kind === "interrogatories").late.rule, /9-11-37\(d\)/);
});

test("setRespondedOn records and clears the date", () => {
  const c = make();
  c.interrogatories[1].respondedOn = "";
  const key = Deficiencies.rows(c).find(r => r.label === "Interrog. 2").key;
  assert.ok(Deficiencies.setRespondedOn(c, key, "2026-02-20"));
  assert.ok(Deficiencies.late(c).some(r => r.label === "Interrog. 2"));
  assert.ok(Deficiencies.setRespondedOn(c, key, ""));
  assert.strictEqual(c.interrogatories[1].respondedOn, undefined);
});
