const test = require("node:test");
const assert = require("node:assert");
const R = require("../modules/robocalls");
const DeadlineRules = require("../modules/deadline-rules");

test("record, calls, validation and the pasted log", () => {
  const c = {};
  assert.ok(R.set(c, { dncOn: "1/1/2026" }).error);
  assert.ok(R.set(c, { consent: "maybe" }).error);
  R.set(c, { caller: "Warranty Co", myNumber: "555-000-1111", consent: "none" });
  assert.strictEqual(R.read(c).cell, true);
  assert.ok(R.addCall(c, { on: "May 1" }).error);
  assert.ok(R.addCall(c, { on: "2026-05-01", time: "2pm" }).error);
  assert.ok(R.addCall(c, { on: "2026-05-01", voice: "robot" }).error);
  const { call } = R.addCall(c, { on: "2026-05-01", time: "14:03", from: "555-123-4567", voice: "prerecorded", purpose: "sales" });
  assert.ok(R.removeCall(c, "nope").error);
  R.removeCall(c, call.id);
  const r = R.importLog(c, "5/1/2026 2:03 PM (555) 123-4567 prerecorded\n2026-05-02 09:15 +1 555-123-4567 SMS\nnothing here\n5/1/2026 2:03 PM 555.123.4567");
  assert.deepStrictEqual(r, { added: 2, skipped: 1 });
  assert.deepStrictEqual(R.read(c).calls.map(x => [x.on, x.time, x.kind, x.voice]), [["2026-05-01", "14:03", "call", "prerecorded"], ["2026-05-02", "09:15", "text", "unknown"]]);
  assert.ok(R.importLog(c, "hello").error);
  assert.strictEqual(R.parseLine("12/31/25 12:30 AM 555-123-4567").time, "00:30");
});

test("which calls count, totals, dates and warnings", () => {
  const c = { robocalls: { caller: "Warranty Co", consent: "gave", dncOn: "2026-01-01", stopOn: "2026-03-01", calls: [
    { id: "1", on: "2026-01-20", from: "1", voice: "prerecorded", purpose: "sales" },
    { id: "2", on: "2026-02-10", from: "1", voice: "live", purpose: "sales" },
    { id: "3", on: "2026-02-20", from: "1", voice: "live", purpose: "sales" },
    { id: "4", on: "2026-03-05", from: "1", voice: "prerecorded", purpose: "sales" },
    { id: "5", on: "2026-03-06", from: "1", kind: "text", purpose: "info" }] } };
  const f = Object.fromEntries(R.flagged(c).map(x => [x.id, x.reasons]));
  assert.deepStrictEqual(f["1"], []);
  assert.deepStrictEqual(f["2"], ["dnc"]);
  assert.deepStrictEqual(f["4"], ["prerecorded", "dnc"]);
  assert.deepStrictEqual(f["5"], []);
  const s = R.totals(c);
  assert.deepStrictEqual([s.counted, s.b, s.c, s.violations, s.low, s.high, s.afterStop], [3, 1, 3, 4, 2000, 6000, 2]);
  assert.strictEqual(R.dates(c, { today: "2026-06-01" }).nextExpires, "2030-02-10");
  assert.strictEqual(R.dates(c).dncEffective, "2026-02-01");
  const w = R.warnings(c, { today: "2026-06-01" }).join("\n");
  assert.match(w, /take it back any reasonable way/);
  assert.match(w, /3 of 5 logged calls may count: 4 possible violations/);
  assert.match(w, /Facebook v\. Duguid/);
  assert.match(w, /runs out 2030-02-10/);
  assert.match(w, /Information, not legal advice\./);
  const n = { robocalls: { consent: "none", calls: [{ id: "1", on: "2026-01-20", voice: "prerecorded", purpose: "debt" }] } };
  assert.deepStrictEqual(R.flagged(n)[0].reasons, ["prerecorded"]);
  assert.match(R.warnings(n).join("\n"), /Fair Debt Collection Practices Act/);
  n.robocalls.cell = false;
  assert.deepStrictEqual(R.flagged(n)[0].reasons, []);
});

test("drafts and deadlines", () => {
  const c = { robocalls: { caller: "Warranty <Co>", myNumber: "555-000-1111", consent: "none", dncOn: "2026-01-01", stopOn: "2026-03-01", calls: [
    { id: "1", on: "2026-03-05", time: "10:00", from: "555-123-4567", voice: "prerecorded", purpose: "sales" }] } };
  const d = R.demandHtml(c, { name: "Pat", today: "2026-04-01" });
  assert.match(d, /Warranty &lt;Co&gt;/);
  assert.match(d, /without my consent/);
  assert.match(d, /2 violations above, that is \$1,000 to \$3,000/);
  assert.match(d, /555-123-4567/);
  assert.match(R.stopHtml(c), /64\.1200\(d\)/);
  assert.match(R.smallClaimsHtml(c, { name: "Pat" }), /Pat v\. Warranty &lt;Co&gt;[\s\S]*\$1,000 \(2 × \$500\)/);
  assert.ok(DeadlineRules.list(c, { now: "2026-04-01" }).some(x => x.id === "rbc-limit" && x.due === "2030-03-05"));
  assert.deepStrictEqual(R.deadlineEntries({ robocalls: { calls: [] } }), []);
});
