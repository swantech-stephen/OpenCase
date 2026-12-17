const test = require("node:test");
const assert = require("node:assert");
const H = require("../modules/health-records-access");
const DeadlineRules = require("../modules/deadline-rules");

test("requests: add, validate, update, remove", () => {
  const c = {};
  assert.ok(H.add(c, { records: "chart" }).error);
  assert.ok(H.add(c, { holder: "Mercy", sentOn: "Oct 1" }).error);
  assert.ok(H.add(c, { holder: "Mercy", format: "fax" }).error);
  const a = H.add(c, { holder: "Mercy Hospital", sentOn: "2026-10-01", format: "electronic" }).request;
  const b = H.add(c, { holder: "Acme Health Plan", kind: "plan" }).request;
  assert.deepStrictEqual([a.id, b.id], ["H1", "H2"]);
  assert.ok(H.update(c, "H1", { holder: "" }).error);
  assert.ok(H.update(c, "H9", { notes: "x" }).error);
  assert.strictEqual(H.update(c, "H1", { feeQuoted: "$25" }).request.feeQuoted, 2500);
  assert.ok(H.remove(c, "H2").removed);
  assert.strictEqual(H.read(c).requests.length, 1);
});

test("answer dates, the one extension, late and denied", () => {
  const r = { sentOn: "2026-10-01", received: [] };
  assert.strictEqual(H.status({ received: [] }).kind, "draft");
  assert.deepStrictEqual(H.status(r, { today: "2026-10-20" }), { kind: "waiting", due: "2026-10-31", extended: false, text: "Due 2026-10-31" });
  const ext = H.status({ ...r, extensionOn: "2026-10-25" }, { today: "2026-11-15" });
  assert.strictEqual(ext.due, "2026-11-30"); assert.ok(ext.extended);
  const lateExt = H.status({ ...r, extensionOn: "2026-11-05" }, { today: "2026-11-15" });
  assert.strictEqual(lateExt.kind, "late"); assert.strictEqual(lateExt.due, "2026-10-31");
  assert.strictEqual(lateExt.ocrBy, "2027-04-29");
  assert.strictEqual(H.status({ ...r, deniedOn: "2026-10-10" }).ocrBy, "2027-04-08");
  assert.strictEqual(H.status({ ...r, receivedOn: "2026-10-15" }).kind, "received");
});

test("fees, warnings, deadlines and drafts", () => {
  const c = {};
  H.add(c, { holder: "Mercy Hospital", sentOn: "2026-10-01", format: "electronic", feeQuoted: 80, records: "my chart", sentHow: "portal" });
  H.add(c, { holder: "Dr. Lee", format: "paper", feeQuoted: 30, perPage: true });
  assert.ok(H.feeIssue(H.find(c, "H1")).includes("$6.50"));
  assert.strictEqual(H.feeIssue(H.find(c, "H2")), "", "per-page fees for paper copies can be cost-based");
  assert.ok(H.feeIssue({ format: "electronic", perPage: true }).includes("per-page"));
  const W = H.warnings(c, { today: "2026-12-17" });
  assert.ok(W.some(w => w.startsWith("Mercy Hospital: no records by 2026-10-31")));
  assert.ok(W.some(w => w.startsWith("Dr. Lee: add the date")));
  assert.ok(W.pop().includes("not legal advice"));
  const D = H.deadlineEntries(c, { today: "2026-12-17" });
  assert.deepStrictEqual(D.map(d => d.id), ["hra-due-H1", "hra-ocr-H1"]);
  const listed = DeadlineRules.list(c, { now: new Date("2026-12-17T12:00:00Z") }).filter(e => e.kind === "health-records");
  assert.deepStrictEqual(listed.map(e => e.id).sort(), ["hra-due-H1", "hra-ocr-H1"]);
  const req = H.requestHtml(H.find(c, "H1"), { name: "Pat Doe", today: "2026-10-01" });
  assert.ok(req.includes("164.524") && req.includes("my chart") && req.includes("electronically"));
  const fu = H.followUpHtml(H.find(c, "H1"), { name: "Pat Doe", today: "2026-12-17" });
  assert.ok(fu.includes("October 31, 2026") && fu.includes("cost-based") && fu.includes("patient portal"));
  const ocr = H.ocrComplaintHtml(H.find(c, "H1"), { name: "Pat Doe", today: "2026-12-17" });
  assert.ok(ocr.includes("Office for Civil Rights") && ocr.includes("have not received") && ocr.includes("$80.00"));
  assert.ok(!H.requestHtml({ holder: "<b>x</b>", kind: "provider" }).includes("<b>x"));
  const marked = H.markReceived(c, "H1", ["u1"], "2026-12-17").request;
  assert.deepStrictEqual([marked.received, marked.receivedOn], [["u1"], "2026-12-17"]);
  assert.deepStrictEqual(H.deadlineEntries(c, { today: "2026-12-17" }), []);
});
