const test = require("node:test");
const assert = require("node:assert");
const U = require("../modules/unemployment-appeal");
const DeadlineRules = require("../modules/deadline-rules");

test("validation and the appeal due date by state", () => {
  const c = {};
  assert.match(U.set(c, { state: "ZZ" }).error, /State/);
  assert.match(U.set(c, { determinationOn: "3/1/2026" }).error, /YYYY-MM-DD/);
  assert.match(U.set(c, { issue: "bored" }).error, /Issue/);
  U.set(c, { state: "GA", determinationOn: "2026-03-02" });
  assert.deepEqual(U.appealDue(c), { due: "2026-03-17", days: 15, rule: "O.C.G.A. Title 34, Ch. 8" });
  U.set(c, { state: "NC" });
  assert.equal(U.appealDue(c).due, "2026-03-12");
  U.set(c, { state: "US" });
  assert.equal(U.appealDue(c), null);
});

test("warnings: days left, late, documents, hearing time", () => {
  const c = {};
  U.set(c, { state: "FL", determinationOn: "2026-03-02", issue: "misconduct" });
  assert.match(U.warnings(c, { today: "2026-03-10" }).join(" "), /due by 2026-03-22.*12 days left/);
  assert.match(U.warnings(c, { today: "2026-04-01" }).join(" "), /ended 2026-03-22.*good cause/);
  assert.match(U.warnings(c, { today: "2026-03-10" }).join(" "), /be a witness/);
  U.set(c, { appealedOn: "2026-03-05", hearingOn: "2026-04-10" });
  U.addDocument(c, { what: "Write-up policy" });
  const w = U.warnings(c, { today: "2026-03-10" }).join(" ");
  assert.match(w, /aren't marked sent/);
  assert.match(w, /hearing time/);
  assert.doesNotMatch(w, /due by/);
});

test("letters and outline", () => {
  const c = {};
  U.set(c, { state: "GA", determinationOn: "2026-03-02", claimNumber: "UI-55", employer: "Peach <Diner>", issue: "misconduct", myReason: "I was late once after a car accident", hearingOn: "2026-04-10", hearingTime: "9:30 AM" });
  U.addWitness(c, { name: "Sam Lee", knows: "saw the schedule" });
  U.addDocument(c, { what: "Tow receipt", sentOn: "2026-04-01" });
  U.addQuestion(c, "Who made the schedule?");
  const letter = U.appealHtml(c, { me: "Jane Roe", today: "2026-03-30" });
  assert.match(letter, /claim UI-55/);
  assert.match(letter, /Peach &lt;Diner&gt;/);
  assert.match(letter, /accepted for good cause/);
  assert.doesNotMatch(U.appealHtml(c, { today: "2026-03-10" }), /good cause/);
  const outline = U.outlineHtml(c, { me: "Jane Roe" });
  assert.match(outline, /Fired for misconduct/);
  assert.match(outline, /Who made the schedule\?/);
  assert.match(outline, /What rule or policy/);
  assert.match(outline, /Sam Lee: saw the schedule/);
  assert.match(outline, /not legal advice/);
  U.remove(c, "questions", "0");
  assert.equal(U.read(c).questions.length, 0);
});

test("deadlines", () => {
  const c = {};
  U.set(c, { state: "TX", determinationOn: "2026-03-02", hearingOn: "2026-04-10" });
  const kinds = DeadlineRules.list(c, { now: new Date("2026-03-05T12:00:00Z") }).filter(e => /^ui-/.test(e.kind));
  assert.deepEqual(kinds.map(e => [e.kind, e.due]), [["ui-appeal", "2026-03-16"], ["ui-hearing", "2026-04-10"]]);
  U.set(c, { appealedOn: "2026-03-04" });
  assert.equal(DeadlineRules.list(c, { now: new Date("2026-03-05T12:00:00Z") }).filter(e => e.kind === "ui-appeal").length, 0);
});
