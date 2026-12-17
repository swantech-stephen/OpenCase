const test = require("node:test");
const assert = require("node:assert");
const MR = require("../modules/medical-records");

test("spots health providers, not banks", () => {
  for (const n of ["Northside Hospital", "Dr. Jane Roe", "CVS Pharmacy", "Peachtree Physical Therapy", "Atlanta Counseling Center"]) assert.ok(MR.isHealthProvider(n), n);
  for (const n of ["Bank of America", "Verizon Wireless", "Acme Trucking"]) assert.ok(!MR.isHealthProvider(n), n);
});

test("the drafted authorization has every element 164.508(c) requires", () => {
  const sp = { id: "SP1", recipient: "Northside Hospital", items: ["ER records"] };
  MR.set(sp, { route: "authorization", patient: "Pat Doe", from: "2025-01-01", to: "2025-06-30" });
  const html = MR.authorizationHtml(sp, { requester: "Pat Doe" });
  assert.deepStrictEqual(MR.missingElements(html), []);
  assert.match(html, /January 1, 2025/);
  assert.ok(MR.missingElements("<p>Please send records.</p>").length >= 8);
});

test("notice route waits out the objection period", () => {
  const sp = { id: "SP2", recipient: "Clinic" };
  MR.set(sp, { route: "notice" });
  assert.strictEqual(MR.status(sp, "2026-03-01").state, "draft");
  MR.set(sp, { noticeSentOn: "2026-03-01" });
  const w = MR.status(sp, "2026-03-05");
  assert.strictEqual(w.state, "waiting"); assert.strictEqual(w.ends, "2026-03-15"); assert.ok(!w.ready);
  assert.strictEqual(MR.status(sp, "2026-03-15").state, "ready");
  MR.set(sp, { objection: "Patient objects" });
  assert.strictEqual(MR.status(sp, "2026-03-20").state, "objected");
  MR.set(sp, { objection: "", sentOn: "2026-03-20", receivedOn: "2026-04-02" });
  assert.strictEqual(MR.status(sp, "2026-04-03").state, "received");
  assert.match(MR.assuranceHtml(sp), /March 15, 2026/);
});

test("qpo route waits for the order; bad values are cleaned", () => {
  const sp = { id: "SP3", recipient: "Hospital" };
  MR.set(sp, { route: "qpo", dob: "not a date", objectDays: 999 });
  assert.strictEqual(sp.medical.dob, ""); assert.strictEqual(sp.medical.objectDays, 60);
  assert.strictEqual(MR.status(sp, "2026-01-01").state, "waiting");
  MR.set(sp, { qpoEnteredOn: "2026-01-10" });
  assert.strictEqual(MR.status(sp, "2026-01-11").state, "ready");
  assert.match(MR.qpoHtml(sp), /164\.512\(e\)\(1\)\(v\)/);
  assert.match(MR.certificationHtml(sp, { law: "GA" }), /24-9-902\(11\)/);
  assert.match(MR.certificationHtml(sp), /902\(11\)/);
  MR.set(sp, { route: "bogus" }); assert.strictEqual(sp.medical.route, "");
});
