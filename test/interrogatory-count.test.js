const test = require("node:test");
const assert = require("node:assert");
const IC = require("../modules/interrogatory-count");

test("a plain question counts once; details of the same topic don't add", () => {
  assert.equal(IC.subparts("Identify every person who inspected the property.").count, 1);
  assert.equal(IC.subparts("Describe the incident, including (a) the date; (b) the time; (c) the location; and (d) each person present.").count, 1);
  assert.equal(IC.subparts("Identify each witness and state their address and telephone number.").count, 1);
  assert.equal(IC.subparts("").count, 0);
});

test("separate topics in one interrogatory count separately", () => {
  const r = IC.subparts("(a) Identify all insurance policies covering the property; (b) describe every repair made in 2023; (c) explain why the locks were changed.");
  assert.equal(r.count, 3);
  assert.equal(IC.subparts("State the amount you claim is owed; and explain why you changed the locks.").count, 2);
  const stem = IC.subparts("Describe the lease, including: (a) who drafted it; (b) explain the basis for the late fee clause; (c) identify every amendment.");
  assert.equal(stem.count, 3, JSON.stringify(stem.parts));
  // e.g. and a lone (a) aren't a list
  assert.equal(IC.subparts("State each fee charged, e.g. late fees, as listed in paragraph (a) of the lease.").count, 1);
});

test("both sides' totals against the limit, with the first number past it, and a count set by hand", () => {
  const caseData = { partyRole: "plaintiff", interrogatories: [
    { id: 1, text: "Identify every person who inspected the property.", servedBy: "plaintiff" },
    { id: 2, text: "(a) Identify all policies; (b) describe every repair; (c) explain why the locks were changed.", servedBy: "plaintiff" },
    { id: 3, text: "State your damages.", servedBy: "defendant" },
    { id: 4, text: "Identify witnesses.", servedBy: "defendant" },
    { id: 5, text: "Identify your doctors.", servedBy: "defendant" }
  ] };
  let c = IC.count({ ...caseData, interrogatoryLimit: 2 }, { law: "GA" });
  assert.equal(c.limit, 2);
  assert.ok(c.own);
  assert.equal(c.ours.total, 4);
  assert.equal(c.ours.overFrom, 2);
  assert.equal(c.theirs.total, 3);
  assert.equal(c.theirs.overFrom, 3, "their third question is the first past the limit");
  assert.match(IC.objection(c), /Interrogatory No\. 3 and each one after it/);

  c = IC.count(caseData, { law: "GA" });
  assert.equal(c.limit, 50);
  assert.match(c.rule, /9-11-33/);
  assert.equal(c.ours.over, false);
  assert.equal(c.ours.left, 46);
  assert.equal(IC.objection(c), "");
  assert.equal(IC.count(caseData, { law: "fl" }).limit, 30);

  assert.ok(IC.setCount(caseData.interrogatories[1], 1, { by: "model", reason: "One topic." }));
  c = IC.count(caseData, { law: "US" });
  assert.equal(c.ours.total, 2);
  assert.equal(c.ours.items[1].by, "model");
  assert.ok(IC.setCount(caseData.interrogatories[1], null));
  assert.equal(IC.count(caseData).ours.total, 4);
  assert.equal(IC.setCount(caseData.interrogatories[1], -1), false);

  const p = IC.preview({ ...caseData, interrogatoryLimit: 5 }, ["Identify X.", "State Y; and explain why Z."]);
  assert.deepEqual([p.before, p.after, p.over], [4, 7, true]);
});
