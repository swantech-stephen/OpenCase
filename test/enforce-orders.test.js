const test = require("node:test");
const assert = require("node:assert");
const E = require("../modules/enforce-orders");
const R = require("../modules/deadline-rules");

const sample = (jurisdiction = "US") => {
  const c = { caseInfo: { jurisdiction }, documents: [{ id: "Exhibit 1", name: "Order granting motion to compel.pdf", tags: ["evidence"], pages: [] }, { id: "Exhibit 2", name: "Letter to counsel.pdf", tags: ["evidence"], pages: [] }] };
  const o = E.addOrder(c, { title: "Order granting motion to compel", docId: "Exhibit 1", enteredOn: "2026-03-03", discovery: true }).order;
  const r = E.addRequirement(c, o.id, { text: "Produce all text messages with the property manager", dueOn: "2026-03-17" }).requirement;
  return { c, o, r };
};

test("orders, requirements and violations: ids, validation and status", () => {
  const { c, o, r } = sample();
  assert.strictEqual(o.id, "O1"); assert.strictEqual(r.id, "R1");
  assert.ok(E.addOrder(c, { title: " " }).error);
  assert.ok(E.addRequirement(c, "O9", { text: "x" }).error);
  assert.ok(E.logViolation(c, "O1", "R1", { text: "" }).error);
  assert.ok(E.setRequirement(c, "O1", "R1", { status: "ignored" }).error);
  let s = E.status(c, "O1", { now: "2026-03-20" });
  assert.deepStrictEqual(s.overdue, ["R1"]);
  assert.ok(!s.ready && s.conferralNeeded);
  const v = E.logViolation(c, "O1", "R1", { on: "2026-03-18", text: "Nothing was produced.", evidence: ["Exhibit 2"] });
  assert.strictEqual(v.violation.id, "V1");
  assert.strictEqual(E.get(c, "O1").requirements[0].status, "violated");
  s = E.status(c, "O1", { now: "2026-03-20" });
  assert.ok(s.ready);
  assert.ok(s.gaps.some(g => /Confer/.test(g)));
  E.setOrder(c, "O1", { conferral: { on: "2026-03-19", how: "email", result: "No reply." } });
  assert.deepStrictEqual(E.status(c, "O1").gaps, []);
  assert.deepStrictEqual(E.suggestedOrders(c).map(d => d.id), ["Exhibit 1"]);
  assert.strictEqual(E.removeViolation(c, "O1", "R1", "V1").removed, "V1");
});

test("compliance dates join the deadline list until done or a motion is filed", () => {
  const { c } = sample();
  const entry = () => R.list(c, { now: "2026-03-10" }).find(e => e.id === "enforce-O1-R1");
  assert.ok(entry(), "listed");
  assert.strictEqual(entry().due, "2026-03-17");
  assert.strictEqual(entry().done, false);
  E.setOrder(c, "O1", { motionFiledOn: "2026-03-25" });
  assert.strictEqual(entry().done, true);
});

test("the federal motion quotes the order, lists each failure with proof, cites Rule 37(b) and asks for relief", () => {
  const { c } = sample();
  E.logViolation(c, "O1", "R1", { on: "2026-03-18", text: "Nothing was produced.", evidence: ["Exhibit 2"] });
  E.setOrder(c, "O1", { conferral: { on: "2026-03-19", how: "email" } });
  const m = E.motionBody(c, "O1", { kind: "contempt", filer: "Ann Lee", other: "Bob Rayburn" });
  assert.ok(m.includes("Order granting motion to compel, entered 2026-03-03 (attached as Exhibit 1)"));
  assert.ok(m.includes("Produce all text messages with the property manager (by 2026-03-17)"));
  assert.ok(m.includes("On 2026-03-18, Nothing was produced. See Exhibit 2."));
  assert.ok(m.includes("Fed. R. Civ. P. 37(b)(2)(A), (C)"));
  assert.ok(m.includes("Shillitani"));
  assert.ok(m.includes("Find Bob Rayburn in civil contempt"));
  assert.ok(m.includes("On 2026-03-19, Ann Lee contacted Bob Rayburn by email"));
  const p = E.proposedOrderBody(c, "O1", { kind: "contempt", other: "Bob Rayburn", complyDays: 10 });
  assert.ok(p.includes("within 10 days") && p.includes("is found in civil contempt"));
});

test("Georgia cites its statutes and USCR 6.4(B); other courts get slots; text is escaped", () => {
  const { c } = sample("GA");
  E.logViolation(c, "O1", "R1", { text: "<b>Refused</b>" });
  const m = E.motionBody(c, "O1", { filer: "Ann Lee", other: "Bob Rayburn" });
  assert.ok(m.includes("O.C.G.A. § 15-1-4(a)(3)") && m.includes("O.C.G.A. § 9-11-37(b)(2)"));
  assert.ok(m.includes("&lt;b&gt;Refused&lt;/b&gt;") && !m.includes("<b>Refused"));
  assert.ok(m.includes("[the proof of this]"));
  assert.ok(/Uniform Superior Court Rule 6\.4\(B\)/.test(E.LAW.GA.conferral));
  const other = sample("TX");
  E.logViolation(other.c, "O1", "R1", { text: "Refused" });
  assert.ok(E.motionBody(other.c, "O1", {}).includes("[your court&#39;s rule or statute on enforcing orders and contempt]"));
  assert.ok(E.status(other.c, "O1").gaps.some(g => /aren't built in/.test(g)));
});
