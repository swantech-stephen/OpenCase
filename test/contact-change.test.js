// Change of address (#776): record a change, update the filer's info, track the notice, draft it
const test = require("node:test");
const assert = require("node:assert/strict");
const C = require("../modules/contact-change");

const kase = () => ({ caseInfo: { filerAddress: "1 Old Rd\nTown, GA 30000", filerPhone: "555-0100", filerEmail: "me@old.example" } });

test("record updates the filer's info, keeps the old one, and refuses no change or a bad email", () => {
  const c = kase();
  assert.match(C.record(c, { phone: "555-0100" }).error, /Nothing changed/);
  assert.match(C.record(c, { email: "nope" }).error, /email/);
  assert.match(C.record(c, { address: "2 New St", effectiveOn: "soon" }).error, /date/);
  const { change } = C.record(c, { address: "2 New St\nCity, GA 30001", effectiveOn: "2026-12-20" }, { today: "2026-12-17" });
  assert.equal(change.id, "C1");
  assert.equal(c.caseInfo.filerAddress, "2 New St\nCity, GA 30001");
  assert.equal(change.before.address, "1 Old Rd\nTown, GA 30000");
  assert.deepEqual(C.whatChanged(change), ["mailing address"]);
  assert.equal(C.record(c, { email: "me@new.example" }).change.id, "C2");
});

test("the notice is due a week after the change and drops off once filed", () => {
  const c = kase();
  C.record(c, { address: "2 New St", effectiveOn: "2026-12-20" }, { today: "2026-12-17" });
  assert.deepEqual(C.deadlineEntries(c).map(e => [e.id, e.due]), [["contact-change-C1", "2026-12-27"]]);
  assert.ok(C.warnings(c, { today: "2026-12-18" }).some(w => /File the notice by December 27, 2026/.test(w)));
  assert.ok(C.warnings(c, { today: "2027-01-05" }).some(w => /isn't marked filed yet/.test(w)));
  assert.match(C.update(c, "C1", { filedOn: "Dec 21" }).error, /date/);
  assert.match(C.update(c, "C9", {}).error, /No change/);
  C.update(c, "C1", { filedOn: "2026-12-21" });
  assert.equal(C.deadlineEntries(c).length, 0);
  assert.ok(C.warnings(c).some(w => /Serve a copy/.test(w)));
});

test("checklist and notice text", () => {
  const c = kase();
  C.record(c, { address: "2 New St", phone: "555-0199", effectiveOn: "2026-12-20" });
  C.update(c, "C1", { servedOn: "2026-12-21", done: { efiling: true } });
  assert.match(C.update(c, "C1", { done: { moon: true } }).error, /Unknown/);
  const steps = C.checklist(C.latest(c));
  assert.equal(steps.find(s => s.key === "efiling").done, true);
  assert.equal(steps.some(s => s.key === "docketWatch"), false);
  assert.equal(C.checklist(C.latest(c), { watching: true }).some(s => s.key === "docketWatch"), true);
  const html = C.noticeHtml(c, "C1", { party: "Plaintiff", name: "Pat Doe" });
  assert.match(html, /Pat Doe, Plaintiff, has a new mailing address and phone, effective December 20, 2026/);
  assert.match(html, /2 New St/);
  assert.match(html, /555-0199/);
  assert.ok(C.warnings({ caseInfo: {} }).some(w => /No mailing address/.test(w)));
});
