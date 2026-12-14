const test = require("node:test");
const assert = require("node:assert");
const D = require("../modules/deadline-rules");

const base = (jurisdiction, extra = {}) => ({
  partyRole: "Defendant",
  caseInfo: { jurisdiction, ...extra },
  interrogatories: [], documentRequests: [], timeline: [], clerkCalendarEvents: []
});

test("service by mail adds the court's extra days, with the rule cited", () => {
  const c = base("US");
  c.interrogatories.push({ text: "State your name.", servedBy: "PLAINTIFF", servedOn: "2026-03-02", serviceMethod: "mail", status: "Pending" });
  const [d] = D.list(c, { now: "2026-03-20" });
  // 30 + 3 = Apr 4, 2026, a Saturday → Monday Apr 6
  assert.equal(d.due, "2026-04-06");
  assert.match(d.rule, /Fed\. R\. Civ\. P\. 33/);
  assert.match(d.rule, /6\(d\)/);
  assert.ok(d.steps.some(s => /Plus 3 days/.test(s)));
  assert.ok(d.steps.some(s => /Saturday/.test(s)));
});

test("electronic service adds nothing; an unknown court's rule says to check", () => {
  const us = base("US");
  us.interrogatories.push({ text: "x", servedBy: "PLAINTIFF", servedOn: "2026-03-02", serviceMethod: "electronic", status: "Pending" });
  assert.equal(D.list(us, { now: "2026-03-02" })[0].due, "2026-04-01");
  const al = base("AL");
  al.interrogatories.push({ text: "x", servedBy: "PLAINTIFF", servedOn: "2026-03-02", serviceMethod: "mail", status: "Pending" });
  const [d] = D.list(al, { now: "2026-03-02" });
  assert.equal(d.due, "2026-04-01");
  assert.ok(d.steps.some(s => /check it/.test(s)));
});

test("the answer deadline runs from service of the complaint under the court's answer rule", () => {
  const c = base("FL", { complaintServedOn: "2026-05-01" });
  const [d] = D.list(c, { now: "2026-05-15" });
  assert.equal(d.id, "answer");
  assert.equal(d.due, "2026-05-21");
  assert.match(d.rule, /1\.140\(a\)/);
  assert.equal(d.when, "due in 6 days");
  assert.equal(d.level, 7);
  // A plaintiff has no answer to file
  assert.equal(D.list({ ...c, partyRole: "Plaintiff" }, { now: "2026-05-15" }).filter(x => x.id === "answer").length, 0);
});

test("warnings start two weeks out and get louder", () => {
  assert.equal(D.warnLevel(20), null);
  assert.equal(D.warnLevel(14), 14);
  assert.equal(D.warnLevel(5), 7);
  assert.equal(D.warnLevel(2), 3);
  assert.equal(D.warnLevel(1), 1);
  assert.equal(D.warnLevel(0), "today");
  assert.equal(D.warnLevel(-1), "overdue");
});

test("our own and answered requests make no deadline; same served date and method is one deadline", () => {
  const c = base("GA");
  c.interrogatories.push(
    { text: "a", servedBy: "PLAINTIFF", servedOn: "2026-03-02", status: "Pending" },
    { text: "b", servedBy: "PLAINTIFF", servedOn: "2026-03-02", status: "Pending" },
    { text: "c", servedBy: "DEFENDANT", servedOn: "2026-03-02", status: "Pending" },
    { text: "d", servedBy: "PLAINTIFF", servedOn: "2026-03-02", status: "Answered", response: "Yes." });
  const list = D.list(c, { now: "2026-03-02" });
  assert.equal(list.length, 1);
  assert.equal(list[0].count, 2);
  assert.deepEqual(list[0].indexes, [0, 1]);
});

test("action items count the same extra days", () => {
  const A = require("../modules/get-action-items");
  const c = base("GA");
  c.interrogatories.push({ text: "a", servedBy: "PLAINTIFF", servedOn: "2026-03-02", serviceMethod: "mail", status: "Pending" });
  const g = A.build(c, { now: new Date("2026-03-03T12:00:00") }).find(x => x.kind === "interrogatories");
  assert.equal(g.items[0].dueOn, "2026-04-06"); // 33 days = Apr 4 (Sat) → Apr 6
});

test("Texas: the answer is due the Monday after 20 days, and unchecked rules say to check them", () => {
  const c = { partyRole: "DEFENDANT", caseInfo: { jurisdiction: "TX", complaintServedOn: "2027-03-01" }, interrogatories: [], documentRequests: [], timeline: [] };
  const d = D.list(c, { now: "2027-03-02" }).find(x => x.id === "answer");
  // Mar 1 + 20 days = Sunday Mar 21; the Monday next after is Mar 22
  assert.equal(d.due, "2027-03-22");
  assert.ok(d.steps.some(s => /next Monday, by 10:00 a\.m\./.test(s)));
  assert.ok(d.steps.some(s => /entered from memory/.test(s)));
  // Day 20 on a Monday: the Monday next after it is a week later
  const c2 = { ...c, caseInfo: { jurisdiction: "TX", complaintServedOn: "2027-03-02" } };
  assert.equal(D.list(c2, { now: "2027-03-02" }).find(x => x.id === "answer").due, "2027-03-29");
});

test("California: electronic service adds two court days", () => {
  const c = { partyRole: "DEFENDANT", caseInfo: { jurisdiction: "CA" }, documentRequests: [], timeline: [],
    interrogatories: [{ text: "Q", servedBy: "PLAINTIFF", servedOn: "2027-06-01", serviceMethod: "electronic", response: "" }] };
  const d = D.list(c, { now: "2027-06-02" }).find(x => x.kind === "interrogatories");
  // Jun 1 + 30 = Jul 1 (Thu); two court days: Jul 2 (Fri), then Jul 5 is a holiday (Independence Day observed), so Jul 6
  assert.equal(d.due, "2027-07-06");
  assert.ok(d.steps.some(s => /2 court days because it was served electronically/.test(s)));
});

test("a case with no court picked says the usual period was counted", () => {
  const c = { partyRole: "DEFENDANT", caseInfo: {}, documentRequests: [], timeline: [],
    interrogatories: [{ text: "Q", servedBy: "PLAINTIFF", servedOn: "2027-06-01", serviceMethod: "hand", response: "" }] };
  const d = D.list(c, { now: "2027-06-02" }).find(x => x.kind === "interrogatories");
  assert.ok(d.steps.some(s => /No court is picked/.test(s)));
  c.caseInfo.responseDays = 30;
  assert.ok(!D.list(c, { now: "2027-06-02" }).find(x => x.kind === "interrogatories").steps.some(s => /No court is picked/.test(s)));
});
