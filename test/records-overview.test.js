const test = require("node:test");
const assert = require("node:assert");
const R = require("../modules/records-overview");
const H = require("../modules/home-inventory");
const I = require("../modules/insurance-policies");
const Ren = require("../modules/renewals");

test("records overview: counts, flags first, farm filter, read-only", () => {
  const c = { testify: [{ id: "n1", text: "- [ ] call agent" }, { id: "n2", text: "ok", archived: true }] };
  H.addItem(c, { what: "TV", price: 100, exhibitUid: "u" });
  I.add(c, { kind: "home", carrier: "Acme", renewsOn: "2026-06-10", decUid: "d" });
  Ren.add(c, { title: "Food permit", due: "2026-05-01" });
  const before = JSON.stringify(c);
  const rows = R.overview(c, { today: "2026-06-01" });
  assert.equal(JSON.stringify(c), before, "reading the overview must not change the case");
  const by = Object.fromEntries(rows.map(r => [r.id, r]));
  assert.equal(by.testify.count, 1);
  assert.deepEqual(by.testify.flags, ["1 note with unchecked to-dos."]);
  assert.equal(by.inventory.count, 1);
  assert.deepEqual(by.inventory.flags, []);
  assert.ok(by.insurance.flags.some(f => /renews 2026-06-10/.test(f)));
  assert.deepEqual(by.renewals.flags, ["Food permit: past due 2026-05-01."]);
  assert.equal(by.farm.count, 0);
  const flagged = rows.filter(r => r.flags.length).map(r => r.id);
  assert.deepEqual(rows.slice(0, flagged.length).map(r => r.id), flagged);
  assert.ok(!R.overview(c, { farm: false }).some(r => r.group === "Farm"));
  const text = R.summaryText(c, { today: "2026-06-01" });
  assert.match(text, /Insurance policies: 1\n  - Homeowners \(Acme\): renews 2026-06-10/);
  assert.equal(R.summaryText({}), "No records kept yet.");
  assert.ok(R.AREAS.every(a => R.GROUPS.includes(a.group)));
});

test("a records matter's next steps: papers first, then what is due, what needs a look, and the gaps", () => {
  const R = require("../modules/records-overview");
  const Renewals = require("../modules/renewals");
  assert.deepStrictEqual(R.nextSteps({}, { today: "2026-03-01" }).map(s => s.id), ["papers", "dates", "overview"]);
  const c = { exhibits: [{ id: "Exhibit 1" }, { id: "Exhibit 2" }, { id: "Exhibit 3" }] };
  Renewals.add(c, { title: "Stall permit", kind: "permit", due: "2026-03-10" });
  Renewals.add(c, { title: "Truck registration", kind: "registration", due: "2026-04-20" });
  Renewals.add(c, { title: "Far off", kind: "other", due: "2027-01-01" });
  const steps = R.nextSteps(c, { today: "2026-03-01" });
  assert.deepStrictEqual(steps.map(s => s.id.replace(/^due-.*/, "due")), ["due", "due", "money", "missing", "overview"]);
  assert.strictEqual(steps[0].title, "Stall permit: due Mar 10, 2026");
  assert.strictEqual(steps[0].urgent, true);
  assert.strictEqual(steps[1].urgent, false);
  assert.ok(steps.every(s => s.action && s.action.fn && s.action.label && s.detail));
  // Reading the steps never changes the matter
  const before = JSON.stringify(c); R.nextSteps(c, { today: "2026-03-01" }); assert.strictEqual(JSON.stringify(c), before);
  assert.match(R.DISCLAIMER, /not legal, tax or financial advice/);
});

test("docLabel says Document on a records matter and leaves a lawsuit alone", () => {
  const M = require("../modules/matter-type");
  assert.strictEqual(M.docLabel({ matterType: "farm" }, "Exhibit 3, Pg 2"), "Document 3, Pg 2");
  assert.strictEqual(M.docLabel({ matterType: "farm" }, "Exhibit A"), "Document A");
  assert.strictEqual(M.docLabel({ matterType: "farm" }, "Exhibit list for trial"), "Exhibit list for trial");
  assert.strictEqual(M.docLabel({}, "Exhibit 3, Pg 2"), "Exhibit 3, Pg 2");
  assert.strictEqual(M.docLabel({ matterType: "personal" }, null), "");
  assert.strictEqual(M.categoryWord({ matterType: "business" }, "Evidence"), "Paper");
  assert.strictEqual(M.categoryWord({ matterType: "business" }, "Discovery"), "Discovery");
  assert.strictEqual(M.categoryWord({}, "Evidence"), "Evidence");
});

test("next steps offer a playbook when its time comes, and an offer can be put off", () => {
  const c = { payments: { lines: [{ id: "p1", date: "2026-07-14", description: "Feed", amount: 5000, kind: "payment" }] } };
  const offers = today => R.nextSteps(c, { today }).filter(s => s.offer).map(s => [s.offer, s.title, s.action.arg]);
  // The first week of August offers July's close; the 20th doesn't
  assert.deepStrictEqual(offers("2026-08-03"), [["month-2026-07", "Close out July 2026", "month-end"]]);
  assert.deepStrictEqual(offers("2026-08-20"), []);
  // A month with nothing kept isn't offered
  assert.deepStrictEqual(offers("2026-10-02"), []);
  // January to April offers last year's tax time; May doesn't
  assert.deepStrictEqual(offers("2027-02-15"), [["tax-2026", "Get 2026's records ready for tax time", "tax-time"]]);
  assert.deepStrictEqual(offers("2027-05-15"), []);
  // Put off: gone for that month, back the next
  assert.strictEqual(R.putOff(c, "month-2026-07"), true);
  assert.strictEqual(R.putOff(c, "month-2026-07"), false);
  assert.strictEqual(R.putOff(c, "anything else"), false);
  assert.deepStrictEqual(offers("2026-08-03"), []);
  c.payments.lines.push({ id: "p2", date: "2026-08-09", description: "Seed", amount: 2000, kind: "payment" });
  assert.deepStrictEqual(offers("2026-09-01").map(o => o[0]), ["month-2026-08"]);
  assert.deepStrictEqual(c.recordsOffersOff, ["month-2026-07"]);
});
