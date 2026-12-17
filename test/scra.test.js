const test = require("node:test");
const assert = require("node:assert");
const S = require("../modules/scra");
const DeadlineRules = require("../modules/deadline-rules");

test("record, matters and validation", () => {
  const c = {};
  assert.ok(S.set(c, { activeFrom: "1/2/2026" }).error);
  assert.ok(S.set(c, { status: "retired" }).error);
  assert.ok(S.set(c, { activeFrom: "2026-05-01", activeTo: "2026-01-01" }).error);
  S.set(c, { member: "Pat Lee", branch: "Army", status: "active", activeFrom: "2025-01-15", activeTo: "2026-06-30", rentDay: "40" });
  assert.strictEqual(S.read(c).rentDay, 28);
  assert.ok(S.addMatter(c, { kind: "parking" }).error);
  const { matter } = S.addMatter(c, { kind: "interest", party: "Acme Auto Finance", rate: 18, before: "true" });
  assert.strictEqual(matter.before, true);
  S.updateMatter(c, matter.id, { sentOn: "2026-02-01", done: true });
  assert.deepStrictEqual([S.read(c).matters[0].sentOn, S.read(c).matters[0].done], ["2026-02-01", true]);
  assert.ok(S.updateMatter(c, "nope", {}).error);
  assert.ok(S.removeMatter(c, "nope").error);
  S.removeMatter(c, matter.id);
  assert.strictEqual(S.read(c).matters.length, 0);
  assert.strictEqual(S.inService(c, { today: "2026-03-01" }), true);
  assert.strictEqual(S.inService(c, { today: "2026-07-01" }), false);
});

test("dates and warnings", () => {
  assert.strictEqual(S.leaseEnds("2026-05-10", 1), "2026-07-01");
  assert.strictEqual(S.leaseEnds("2026-05-01", 1), "2026-07-01");
  assert.strictEqual(S.leaseEnds("2026-05-10", 15), "2026-06-14");
  const c = { scra: { activeFrom: "2025-01-15", activeTo: "2026-06-30", matters: [
    { id: "a", kind: "interest", party: "Bank", before: false }, { id: "b", kind: "default", party: "County Court" }, { id: "c", kind: "lease", sentOn: "2026-05-10" }, { id: "d", kind: "lawsuit" }] } };
  assert.deepStrictEqual(S.dates(c), { interestBy: "2026-12-27", reopenDefaultBy: "2026-09-28", foreclosureUntil: "2027-06-30", leaseEnds: "2026-07-01" });
  const w = S.warnings(c, { today: "2026-07-01" }).join("\n");
  assert.match(w, /scra\.dmdc\.osd\.mil/);
  assert.match(w, /only debts taken out before active duty/);
  assert.match(w, /by 2026-12-27/);
  assert.match(w, /reopen a default judgment by 2026-09-28/);
  assert.match(w, /commanding officer/);
  assert.match(w, /lease ends 2026-07-01/);
  assert.match(w, /Information, not legal advice\./);
  assert.match(S.warnings(c, { today: "2027-01-01" }).join("\n"), /ended 2026-12-27/);
});

test("drafts and deadlines", () => {
  const c = { scra: { member: "Pat <Lee>", branch: "Navy", activeFrom: "2025-01-15", activeTo: "2026-06-30", ordersOn: "2026-04-01", matters: [
    { id: "a", kind: "interest", party: "Acme Auto", detail: "Loan 1234", rate: "18%", before: true }, { id: "b", kind: "default", party: "Fulton County Magistrate Court", detail: "Smith v. Lee, 26-CV-1" }, { id: "c", kind: "lease", party: "Oak Apts", sentOn: "2026-05-10" }] } };
  const h = S.interestHtml(c, { today: "2026-05-01" });
  assert.match(h, /Pat &lt;Lee&gt;/);
  assert.match(h, /§ 3937/);
  assert.match(h, /current rate is 18%/);
  assert.match(S.leaseHtml(c, { today: "2026-05-10" }), /July 1, 2026/);
  assert.match(S.stayHtml(c), /does not waive any defense/);
  assert.match(S.defaultHtml(c), /Smith v\. Lee[\s\S]*3931\(g\)[\s\S]*June 30, 2026/);
  const ids = DeadlineRules.list(c, { now: "2026-05-01" }).map(d => d.id);
  assert.ok(["scra-interest", "scra-reopen", "scra-lease"].every(x => ids.includes(x)), ids.join(","));
  c.scra.matters[0].sentOn = "2026-05-02";
  assert.deepStrictEqual(S.deadlineEntries(c, { today: "2026-05-01" }).map(d => d.id), ["scra-reopen", "scra-lease"]);
});
