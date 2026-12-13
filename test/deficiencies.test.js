// Discovery deficiency tracker (issue #274): their responses to our requests, rated complete / incomplete / evasive /
// objections only / no response, with the user's decision over the automatic reading and the AI's suggestion
const test = require("node:test");
const assert = require("node:assert");
const Deficiencies = require("../modules/deficiencies");

function makeCase() {
  return {
    partyRole: "PLAINTIFF",
    caseInfo: {},
    interrogatories: [
      { id: "i1", servedBy: "PLAINTIFF", text: "Identify every inspector.", response: "Defendant objects to this interrogatory as overly broad and unduly burdensome.", status: "Objection", servedOn: "2026-01-05" },
      { id: "i2", servedBy: "PLAINTIFF", text: "State the date of the inspection.", response: "Investigation continues; Defendant will supplement.", status: "Answered", servedOn: "2026-01-05" },
      { id: "i3", servedBy: "PLAINTIFF", text: "Identify the roofer.", response: "Acme Roofing, LLC, 12 Main St.", status: "Answered", servedOn: "2026-01-05" },
      { id: "i4", servedBy: "DEFENDANT", text: "Their question to us.", response: "", servedOn: "2026-01-05" }
    ],
    documentRequests: [
      { id: "d1", servedBy: "PLAINTIFF", text: "All invoices.", response: "", status: "Pending", servedOn: "2026-01-05" }
    ],
    timeline: [
      { uid: "t1", servedBy: "PLAINTIFF", event: "Admit you received the invoice.", response: "Defendant lacks sufficient knowledge to admit or deny.", status: "Denied", servedOn: "2026-01-05" }
    ]
  };
}

test("only our requests, each read from the response's wording", () => {
  const rows = Deficiencies.rows(makeCase(), { today: "2026-03-01" });
  const by = Object.fromEntries(rows.map(r => [r.label, r.status]));
  assert.deepStrictEqual(by, { "Interrog. 1": "objection", "Interrog. 2": "incomplete", "Interrog. 3": "", "RFP 1": "none", "RFA 1": "evasive" });
  assert.ok(!rows.some(r => r.text === "Their question to us."));
});

test("a request not yet due is not flagged", () => {
  const rows = Deficiencies.rows(makeCase(), { today: "2026-01-10" });
  assert.strictEqual(rows.find(r => r.label === "RFP 1").status, "");
});

test("the user's decision wins; AI suggestions wait to be accepted", () => {
  const c = makeCase();
  const key = Deficiencies.rows(c, { today: "2026-03-01" }).find(r => r.label === "Interrog. 3").key;
  assert.ok(Deficiencies.suggest(c, key, { status: "evasive", reason: "Gives no phone number or contact person." }));
  let row = Deficiencies.rows(c, { today: "2026-03-01" }).find(r => r.key === key);
  assert.strictEqual(row.status, "");
  assert.strictEqual(row.suggestion.status, "evasive");
  assert.ok(Deficiencies.accept(c, key));
  row = Deficiencies.rows(c, { today: "2026-03-01" }).find(r => r.key === key);
  assert.deepStrictEqual([row.status, row.decided, row.suggestion], ["evasive", true, null]);
  assert.match(Deficiencies.problemText(row), /evasive.*Gives no phone number/);
  // Marking the objection-only one complete takes it out of the deficient list
  const k1 = Deficiencies.rows(c, { today: "2026-03-01" }).find(r => r.label === "Interrog. 1").key;
  Deficiencies.set(c, k1, { status: "complete" });
  assert.deepStrictEqual(Deficiencies.deficient(c, { today: "2026-03-01" }).map(r => r.label), ["Interrog. 2", "Interrog. 3", "RFP 1", "RFA 1"]);
  assert.strictEqual(Deficiencies.set(c, k1, { status: "bogus" }), false);
});

test("rule citations for federal and Georgia courts", () => {
  assert.strictEqual(Deficiencies.ruleFor("US").evasive, "Fed. R. Civ. P. 37(a)(4)");
  assert.strictEqual(Deficiencies.ruleFor("GA").conference, "Uniform Superior Court Rule 6.4(B)");
  assert.strictEqual(Deficiencies.ruleFor("TX").compel, "");
});
