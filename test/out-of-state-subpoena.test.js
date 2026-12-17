const test = require("node:test");
const assert = require("node:assert");
const Sp = require("../modules/subpoenas");
const O = require("../modules/out-of-state-subpoena");

test("finds the state in an address", () => {
  assert.equal(O.stateOf("100 Peachtree St\nAtlanta, GA 30303"), "GA");
  assert.equal(O.stateOf("1 Broadway, Nashville, Tennessee 37201"), "TN");
  assert.equal(O.stateOf("PO Box 9, Charlotte, NC"), "NC");
  assert.equal(O.stateOf("Somewhere"), "");
  assert.equal(O.stateOf("12 West Virginia Ave, Charleston, West Virginia"), "WV");
});

test("state case: UIDDA steps, commission, clerk letter (#760)", () => {
  const c = { caseInfo: { jurisdiction: "GA", court: "Superior Court of Fulton County", plaintiff: "Jane Doe", defendant: "Acme", caseNumber: "26CV1" } };
  const { subpoena } = Sp.add(c, { recipient: "Big Bank", address: "1 Main St, Charlotte, NC 28202", kind: "documents", items: "Statements", dueOn: "2027-02-01" });
  const { subpoena: local } = Sp.add(c, { recipient: "Local Co", address: "Atlanta, GA 30303", kind: "documents", items: "Invoices" });
  const r = O.review(c, subpoena.id);
  assert.equal(r.recipientState, "NC");
  assert.ok(r.outOfState);
  assert.equal(r.path, "uidda");
  assert.match(r.steps[0].text, /North Carolina has adopted/);
  assert.ok(r.warnings.some(w => /don't need to hire a lawyer in North Carolina/.test(w)));
  assert.equal(O.review(c, local.id).outOfState, false);
  assert.deepEqual(O.crossing(c).map(x => x.id), [subpoena.id]);
  O.set(c, subpoena.id, { county: "Mecklenburg", uidda: "yes", requestedOn: "2027-01-05" });
  assert.equal(O.review(c, subpoena.id).steps.filter(s => s.done).length, 2);
  const letter = O.clerkRequestHtml(c, subpoena.id, { sender: "Jane Doe" });
  assert.match(letter, /Mecklenburg County, North Carolina/);
  assert.match(letter, /pending in Georgia/);
  assert.match(letter, /Statements/);
  O.set(c, subpoena.id, { uidda: "no" });
  assert.equal(O.review(c, subpoena.id).path, "commission");
  assert.match(O.set(c, subpoena.id, { state: "ZZ" }).error, /Pick a state/);
});

test("federal case: nationwide service, 100-mile place", () => {
  const c = { caseInfo: { jurisdiction: "US", court: "United States District Court for the Northern District of Georgia" } };
  const { subpoena } = Sp.add(c, { recipient: "Big Bank", address: "Charlotte, NC 28202", kind: "documents", items: "Statements" });
  const r = O.review(c, subpoena.id);
  assert.equal(r.caseState, "GA");
  assert.equal(r.path, "federal");
  assert.ok(r.steps.some(s => /100 miles/.test(s.text)));
  assert.ok(r.warnings.some(w => /45\(f\)/.test(w)));
  assert.equal(O.crossing(c).length, 0);
});
