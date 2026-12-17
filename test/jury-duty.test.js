const test = require("node:test");
const assert = require("node:assert");
const J = require("../modules/jury-duty");
const DeadlineRules = require("../modules/deadline-rules");

test("summons, request validation, postponement dates and warnings", () => {
  const c = {};
  assert.ok(J.set(c, { reportOn: "Monday" }).error);
  assert.ok(J.set(c, { request: "skip" }).error);
  assert.ok(J.set(c, { reason: "bored" }).error);
  assert.ok(J.set(c, { preferFrom: "2027-03-01", preferTo: "2027-02-01" }).error);
  J.set(c, { court: "County Court", jurorNo: "J-55", reportOn: "2027-01-11", replyBy: "2027-01-04", request: "postpone", reason: "travel", state: "tx" });
  assert.strictEqual(J.read(c).state, "TX");
  let w = J.warnings(c, { today: "2026-12-30" }).join(" ");
  assert.match(w, /Send the request by 2027-01-04: 5 days left/); assert.match(w, /tickets/); assert.match(w, /Information, not legal advice\.$/);
  assert.match(J.warnings(c, { today: "2027-01-05" }).join(" "), /has passed/);
  assert.deepStrictEqual(DeadlineRules.list(c).filter(e => e.kind === "jury-duty").map(e => [e.id, e.due]).sort(), [["jdy-reply", "2027-01-04"], ["jdy-report", "2027-01-11"]]);
  J.set(c, { sentOn: "2027-01-02" });
  assert.match(J.warnings(c, { today: "2027-01-08" }).join(" "), /No answer yet/);
  J.set(c, { answer: "granted", newReportOn: "2027-04-05" });
  assert.strictEqual(J.serveOn(J.read(c)), "2027-04-05");
  assert.deepStrictEqual(J.deadlineEntries(c).map(e => [e.id, e.due]), [["jdy-report", "2027-04-05"]]);
  J.attachProof(c, ["u1", "u1"]);
  assert.deepStrictEqual(J.read(c).proof, ["u1"]);
});

test("excuse granted, missed summons and drafts", () => {
  const c = {};
  J.set(c, { court: "County <Court>", jurorNo: "J-1", reportOn: "2027-01-11", request: "excuse", reason: "medical", employer: "Acme" });
  J.attachProof(c, ["u1"]);
  const req = J.requestHtml(c, { label: () => "Ex. 2 doctor note" });
  assert.match(req, /excused/); assert.match(req, /County &lt;Court&gt;/); assert.match(req, /Ex\. 2 doctor note/); assert.match(req, /postpone my service/);
  assert.match(J.employerHtml(c, {}), /Acme/);
  assert.match(J.warnings(c).join(" "), /employers/);
  J.set(c, { answer: "denied" });
  assert.match(J.warnings(c).join(" "), /postponement/);
  J.set(c, { answer: "granted" });
  assert.strictEqual(J.deadlineEntries(c).length, 0);
  J.set(c, { missed: true, missedNoticeOn: "2027-02-01", hearingOn: "2027-02-20" });
  assert.deepStrictEqual(J.deadlineEntries(c).map(e => e.id), ["jdy-hearing"]);
  assert.match(J.missedHtml(c, {}), /reschedule/);
  assert.match(J.warnings(c).join(" "), /hearing on 2027-02-20/);
});
