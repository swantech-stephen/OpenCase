// School records request and correction (FERPA) (#1042)
const test = require("node:test");
const assert = require("node:assert/strict");
const S = require("../modules/school-records");

test("requests and disputes validate", () => {
  const c = {};
  assert.match(S.set(c, { disclosedOn: "fall" }).error, /disclosedOn should be/);
  assert.match(S.addRequest(c, { askedOn: "" }).error, /askedOn should be/);
  assert.equal(S.addRequest(c, { askedOn: "2026-10-01" }).item.what, "All education records");
  assert.equal(S.updateRequest(c, "R1", { receivedOn: "2026-10-20" }).item.receivedOn, "2026-10-20");
  assert.match(S.updateRequest(c, "R4", {}).error, /No request R4/);
  assert.match(S.addDispute(c, { record: "" }).error, /which record is wrong/);
  assert.match(S.addDispute(c, { record: "x", answer: "maybe" }).error, /answer is one of/);
  assert.equal(S.addDispute(c, { record: "Discipline note 3/2" }).item.id, "D1");
  assert.equal(S.updateDispute(c, "D1", { answer: "refused" }).item.answer, "refused");
  assert.match(S.remove(c, "D7").error, /No item D7/);
  assert.equal(S.remove(c, "R1").ok, true);
});

test("late requests, refusal without hearing, statement, complaint window", () => {
  const c = {}, today = "2026-12-18";
  S.set(c, { student: "Sam", school: "Lincoln Middle", disclosedOn: "2026-09-01", adultStudent: true });
  S.addRequest(c, { askedOn: "2026-10-01" });
  S.addRequest(c, { askedOn: "2026-12-01", what: "Emails" });
  S.addDispute(c, { record: "Fight on 3/2", answer: "refused" });
  S.addDispute(c, { record: "Attendance", answer: "hearingLost" });
  const A = S.analysis(c, { today });
  assert.deepEqual([A.late, A.refusedNoHearing, A.noStatement, A.complaintBy, A.complaintPassed], [1, 1, 1, "2027-02-28", false]);
  const w = S.warnings(c, { today }).join("\n");
  for (const s of ["1 records request is past the 45 days", "without a hearing", "place a statement", "by February 28, 2027", "rights belong to the student", "Information, not legal advice."]) assert.ok(w.includes(s), s);
  assert.deepEqual(S.deadlineEntries(c, { today }).map(e => [e.id, e.due]), [["fer-R2", "2027-01-15"], ["fer-complaint", "2027-02-28"]]);
});

test("drafts", () => {
  const c = {};
  S.set(c, { student: "Sam <Lee>", school: "Lincoln Middle", district: "Metro SD", disclosedOn: "2026-09-01", disclosure: "Shared discipline file with a coach" });
  S.addRequest(c, { askedOn: "2026-10-01" });
  S.addDispute(c, { record: "Fight on 3/2", why: "Sam was not there", asked: "Remove it", answer: "refused" });
  assert.match(S.requestHtml(c, { name: "Pat" }), /Lincoln Middle, Metro SD[\s\S]*parent of Sam &lt;Lee&gt;[\s\S]*within 45 days[\s\S]*Pat/);
  assert.match(S.amendHtml(c), /Fight on 3\/2: Sam was not there\. Correction asked: Remove it/);
  assert.match(S.hearingHtml(c), /99\.21[\s\S]*Fight on 3\/2/);
  const comp = S.complaintHtml(c, { today: "2026-12-18" });
  for (const x of ["Student Privacy Policy Office", "not answered within 45 days", "refused without offering a hearing", "Shared discipline file"]) assert.ok(comp.includes(x), x);
});
