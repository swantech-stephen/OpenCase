const test = require("node:test");
const assert = require("node:assert");
const D = require("../modules/disability-access");
const DeadlineRules = require("../modules/deadline-rules");

test("validation and the law by kind of place", () => {
  const c = {};
  assert.ok(D.set(c, { placeKind: "church" }).error);
  assert.ok(D.set(c, { need: "money" }).error);
  assert.ok(D.set(c, { firstOn: "last week" }).error);
  assert.ok(D.addEvent(c, { date: "x" }).error);
  assert.ok(D.addEvent(c, { date: "2099-01-01", kind: "yelled" }).error);
  assert.ok(D.removeEvent(c, "nope").error);
  assert.strictEqual(D.law(c), null);
  D.set(c, { placeKind: "business" });
  assert.strictEqual(D.law(c).law, "ADA Title III");
  D.set(c, { placeKind: "school" });
  assert.match(D.law(c).agency, /Office for Civil Rights/);
});

test("the latest denial starts the 180 days; the lawsuit limit borrows personal injury", () => {
  const c = {};
  D.set(c, { placeKind: "government", place: "City Hall", state: "GA", firstOn: "2099-01-10" });
  assert.strictEqual(D.dates(c).complaintBy, "2099-07-09");
  D.addEvent(c, { date: "2099-02-01", kind: "denied" });
  const d = D.dates(c);
  assert.deepStrictEqual([d.start, d.complaintBy, d.limitBy], ["2099-02-01", "2099-07-31", "2101-02-01"]);
  assert.deepStrictEqual(D.deadlineEntries(c, { today: "2099-03-01" }).map(e => e.id), ["dax-complaint", "dax-limit"]);
  assert.ok(DeadlineRules.list(c, { now: "2099-03-01" }).some(x => x.id === "dax-complaint"));
  D.addEvent(c, { date: "2099-03-02", kind: "complaint" });
  assert.deepStrictEqual(D.deadlineEntries(c, { today: "2099-03-03" }).map(e => e.id), ["dax-limit"]);
  assert.match(D.warnings(c, { today: "2099-09-01" }).join(" "), /window for an agency complaint .* passed/);
});

test("warnings and drafts", () => {
  const c = { caseInfo: { court: "Superior Court", caseNumber: "24-1" } };
  D.set(c, { placeKind: "court", need: "communication", describe: "an ASL interpreter" });
  const w = D.warnings(c).join(" ");
  assert.match(w, /Interpreter and accessibility requests/);
  assert.match(w, /Information, not legal advice/);
  assert.match(D.courtHtml(c, { name: "Pat" }), /ASL interpreter/);
  assert.match(D.courtHtml(c), /24-1/);
  D.set(c, { placeKind: "business", need: "animal" });
  assert.match(D.warnings(c).join(" "), /two questions/);
  assert.match(D.warnings(c).join(" "), /not money damages/);
  assert.match(D.requestHtml(c), /ADA Title III/);
  assert.match(D.complaintHtml(c), /Department of Justice/);
});
