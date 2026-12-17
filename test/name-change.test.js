const test = require("node:test");
const assert = require("node:assert");
const N = require("../modules/name-change");
const DeadlineRules = require("../modules/deadline-rules");

test("validation and timeline", () => {
  const c = {};
  assert.match(N.set(c, { state: "ZZ" }).error, /State/);
  assert.match(N.set(c, { person: "pet" }).error, /adult or child/);
  assert.match(N.set(c, { filedOn: "soon" }).error, /filedOn/);
  N.set(c, { state: "GA", filedOn: "2026-03-02" });
  assert.deepEqual(N.timeline(c), { publishBy: "2026-03-09", publishEnds: "2026-03-30", hearingFrom: "2026-04-01" });
  N.set(c, { publishStartOn: "2026-03-05" });
  assert.equal(N.timeline(c).publishEnds, "2026-03-26");
  N.set(c, { state: "FL" });
  assert.deepEqual(N.timeline(c), { publishBy: "", publishEnds: "", hearingFrom: "" });
});

test("warnings", () => {
  const c = {};
  N.set(c, { state: "GA", person: "child", filedOn: "2026-03-02", hearingOn: "2026-03-20", currentName: "Sam Roe" });
  let w = N.warnings(c, { today: "2026-03-15" }).join(" | ");
  assert.match(w, /current and the new name/);
  assert.match(w, /name both parents/);
  assert.match(w, /should have started by 2026-03-09/);
  assert.match(w, /earlier than 2026-04-01/);
  assert.match(w, /O\.C\.G\.A\. § 19-12-1/);
  N.set(c, { otherParent: "Pat Roe", state: "TX", person: "adult" });
  w = N.warnings(c).join(" | ");
  assert.match(w, /Fingerprints/);
  assert.doesNotMatch(w, /hasn't consented/);
});

test("agencies after the order", () => {
  const c = {};
  N.set(c, { orderOn: "2026-05-01" });
  assert.equal(N.read(c).agencies.length, N.AGENCIES.length);
  N.setAgency(c, "G1", "2026-05-03");
  assert.match(N.addAgency(c, "").error, /agency/);
  N.addAgency(c, "Gym");
  assert.equal(N.seedAgencies(c).length, N.AGENCIES.length + 1);
  const w = N.warnings(c).join(" | ");
  assert.match(w, /Still to update: Driver's license or ID/);
  assert.doesNotMatch(w, /Still to update: Social Security/);
});

test("drafts", () => {
  const c = {};
  N.set(c, { state: "CA", county: "Alameda", currentName: "Jane <Roe>", newName: "Jane Smith", person: "child", otherParent: "Pat Roe", otherParentConsents: true, filedOn: "2026-02-01", hearingOn: "2026-03-20", orderOn: "2026-03-20" });
  const p = N.petitionOutlineHtml(c);
  assert.match(p, /superior court of Alameda County, California/);
  assert.match(p, /minor child Jane &lt;Roe&gt;/);
  assert.match(p, /Pat Roe consents/);
  assert.match(p, /once a week for 4 weeks/);
  assert.match(N.publicationNoticeHtml(c), /before the hearing on March 20, 2026/);
  assert.match(N.agencyLetterHtml(c, "G1"), /Social Security[\s\S]*order dated March 20, 2026/);
});

test("deadlines and case kind", () => {
  const c = {};
  N.set(c, { state: "GA", filedOn: "2099-01-05", hearingOn: "2099-02-20" });
  const e = DeadlineRules.list(c, { now: new Date("2099-01-05T12:00:00Z") }).filter(x => x.kind === "name-change");
  assert.deepEqual(e.map(x => x.due).sort(), ["2099-01-12", "2099-02-20"]);
  const K = require("../modules/case-kinds");
  assert.equal(K.suggest({ caseInfo: { summary: "I want to legally change my name" } }).id, "name");
});
