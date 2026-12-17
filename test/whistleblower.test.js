const test = require("node:test");
const assert = require("node:assert");
const W = require("../modules/whistleblower");
const DeadlineRules = require("../modules/deadline-rules");

test("record, laws, timeline and validation", () => {
  const c = {};
  assert.ok(W.set(c, { retaliationOn: "5/1/2026" }).error);
  assert.ok(W.set(c, { laws: ["osha", "nope"] }).error);
  assert.ok(W.set(c, { laws: "osha" }).error);
  W.set(c, { employer: "Acme Freight", reported: "unsafe forklift and an injury", reportedTo: "OSHA", reportedOn: "2026-04-15", retaliation: "Fired", retaliationOn: "2026-05-01" });
  assert.deepStrictEqual(W.suggest(c), ["osha"]);
  W.toggleLaw(c, "staa", true); W.toggleLaw(c, "osha", true); W.toggleLaw(c, "staa", true);
  assert.deepStrictEqual(W.read(c).laws, ["osha", "staa"]);
  W.toggleLaw(c, "staa", false);
  assert.deepStrictEqual(W.read(c).laws, ["osha"]);
  assert.ok(W.toggleLaw(c, "nope", true).error);
  assert.ok(W.addEvent(c, { on: "2026-04-20" }).error);
  assert.ok(W.addEvent(c, { on: "April", what: "x" }).error);
  const { event } = W.addEvent(c, { on: "2026-04-20", what: "Supervisor said I'd regret it", kind: "other" });
  assert.ok(W.removeEvent(c, "nope").error);
  assert.strictEqual(W.read(c).events.length, 1);
  W.removeEvent(c, event.id);
  assert.strictEqual(W.read(c).events.length, 0);
});

test("deadlines, shortest first, and warnings", () => {
  const c = { whistleblower: { reported: "overtime pay", reportedOn: "2026-04-15", retaliationOn: "2026-05-01", laws: ["wages", "nlra", "osha", "state", "discrimination", "fca"] } };
  assert.deepStrictEqual(W.deadlines(c).map(d => [d.id, d.due]), [["osha", "2026-05-31"], ["discrimination", "2026-10-28"], ["nlra", "2026-11-01"], ["wages", "2028-05-01"], ["fca", "2029-05-01"], ["state", ""]]);
  const w = W.warnings(c, { today: "2026-05-28" }).join("\n");
  assert.match(w, /Urgent: The shortest open deadline is 2026-05-31/);
  assert.match(w, /whistleblowers\.gov/);
  assert.match(w, /16 days after the report\. Close timing/);
  assert.match(w, /as short as 90 days/);
  assert.match(w, /Information, not legal advice\./);
  assert.match(W.warnings(c, { today: "2026-06-05" }).join("\n"), /Passed: Workplace safety or health \(OSHA 11\(c\)\) \(2026-05-31\)/);
  assert.match(W.warnings({ whistleblower: { reported: "billing fraud on Medicare" } }).join("\n"), /False Claims Act/);
  assert.match(W.warnings({}).join("\n"), /count from that date, not from your report/);
});

test("drafts and deadlines", () => {
  const c = { whistleblower: { employer: "Acme <Freight>", reported: "unsafe brakes", reportedOn: "2026-04-15", retaliation: "Fired me", retaliationOn: "2026-05-01", laws: ["staa", "osha"], events: [{ id: "a", on: "2026-04-20", what: "Written up for being late", kind: "retaliation" }] } };
  const h = W.complaintHtml(c, { name: "Pat" });
  assert.match(h, /Acme &lt;Freight&gt;/);
  assert.match(h, /OSHA 11\(c\)\) \(29 U\.S\.C\. § 660\(c\)\), file by 2026-05-31; Truck/);
  const tl = W.timelineHtml(c, { name: "Pat" });
  assert.ok(tl.indexOf("2026-04-15") < tl.indexOf("2026-04-20") && tl.indexOf("2026-04-20") < tl.indexOf("2026-05-01"));
  assert.match(W.preserveHtml(c, { today: "2026-05-02" }), /I believe the action taken against me \(Fired me\) on May 1, 2026 was in retaliation/);
  const ids = DeadlineRules.list(c, { now: "2026-05-02" }).map(d => d.id);
  assert.ok(ids.includes("wbl-osha") && ids.includes("wbl-staa"));
  c.whistleblower.filedOn = "2026-05-10";
  assert.deepStrictEqual(W.deadlineEntries(c, { today: "2026-05-02" }), []);
});
