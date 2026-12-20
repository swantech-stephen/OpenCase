const test = require("node:test");
const assert = require("node:assert");
const N = require("../modules/notice-reader");
const R = require("../modules/deadline-rules");

// Three made-up notices
const FIXED = [{ cite: "Exhibit 3, Pg 1", text: `Department of Employment Security\nUnemployment Insurance Division\nNotice Date: March 3, 2027\nClaimant: Jordan Lee\nYour claim for unemployment benefits is denied because you were discharged for misconduct.\nIf you disagree, you may file an appeal. Your appeal must be received by March 24, 2027.` }];
const WITHIN = [{ cite: "Exhibit 4, Pg 1", text: `City of Riverton Code Enforcement\nDate: 04/10/2027\nNOTICE OF VIOLATION\nYou are in violation of Municipal Code 8.12 (tall grass and weeds).\nFine: $150.00\nYou may request a hearing within 15 days of the date of this notice. A re-inspection will follow.` }];
const NONE = [{ cite: "Exhibit 5, Pg 1", text: `Riverside Homeowners Association\nMay 1, 2027\nWe have determined that the fence at your lot does not match the architectural guidelines in the Declaration of Covenants.\nPlease contact us to discuss.` }];

test("a notice with a printed deadline: fields, area, calendar", () => {
  const r = N.readText(FIXED);
  assert.strictEqual(r.fields.from, "Department of Employment Security");
  assert.strictEqual(r.fields.date, "2027-03-03");
  assert.match(r.fields.decision, /is denied because you were discharged for misconduct/);
  assert.strictEqual(r.fields.deadline, "2027-03-24");
  assert.strictEqual(r.fields.answer, "file an appeal");
  assert.strictEqual(r.quotes.deadline.cite, "Exhibit 3, Pg 1");
  assert.deepStrictEqual(N.deadline(r), { due: "2027-03-24", how: "printed", quote: "If you disagree, you may file an appeal. Your appeal must be received by March 24, 2027.", cite: "Exhibit 3, Pg 1" });
  assert.strictEqual(N.areas(FIXED)[0].area, "Unemployment appeal");
  const c = {};
  N.add(c, r, { exhibitUid: "u3", cite: "Exhibit 3", area: "Unemployment appeal", today: "2027-03-05" });
  const d = N.deadlineEntries(c);
  assert.strictEqual(d[0].due, "2027-03-24");
  assert.match(d[0].title, /^File an appeal: notice from Department of Employment Security dated 2027-03-03$/);
  assert.match(d[0].rule, /Printed on the notice: “If you disagree/);
  // The same exhibit again updates it
  assert.strictEqual(N.add(c, r, { exhibitUid: "u3" }).added, false);
  assert.strictEqual(c.notices.length, 1);
});

test("'within 15 days of the date of this notice' is counted from the notice's date", () => {
  const r = N.readText(WITHIN);
  assert.strictEqual(r.fields.date, "2027-04-10");
  assert.deepStrictEqual(r.fields.within, { days: 15, business: false });
  assert.strictEqual(r.fields.amount, 15000);
  assert.strictEqual(r.fields.answer, "request a hearing");
  const d = N.deadline(r);
  assert.strictEqual(d.due, "2027-04-25");
  assert.match(d.how, /15 days from the notice's date \(2027-04-10\)/);
  assert.strictEqual(N.areas(WITHIN)[0].area, "Code enforcement");
  assert.strictEqual(N.addDays("2027-04-09", 3, true), "2027-04-14");
});

test("no deadline on the page: none is made up", () => {
  const r = N.readText(NONE);
  assert.strictEqual(r.fields.from, "Riverside Homeowners Association");
  assert.strictEqual(r.fields.date, "2027-05-01");
  assert.strictEqual(N.deadline(r), null);
  assert.strictEqual(N.areas(NONE)[0].area, "HOA dispute");
  const c = {}; N.add(c, r, {});
  assert.deepStrictEqual(N.deadlineEntries(c), []);
});

test("the model's fields are kept only with their words on the page", () => {
  const m = N.fromModel({ from: "Department of Employment Security", deadline: "2027-03-24", amount: "$999.00", within_days: 10,
    quotes: [{ field: "from", quote: "Department of Employment Security", page: 1 }, { field: "deadline", quote: "Your appeal must be received by March 24, 2027", page: 1 }, { field: "amount", quote: "you owe $999.00" }, { field: "within_days", quote: "within 10 days" }] }, FIXED);
  assert.deepStrictEqual(Object.keys(m.fields).sort(), ["deadline", "from"]);
});
