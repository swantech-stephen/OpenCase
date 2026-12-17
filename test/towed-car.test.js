const test = require("node:test");
const assert = require("node:assert");
const T = require("../modules/towed-car");

test("totals count storage days from the tow, including the tow day", () => {
  const c = {};
  assert.ok(!T.set(c, { towedOn: "2026-12-14", towFee: "272", storagePerDay: "22.85", releaseFee: "50" }).error);
  const t = T.totals(c, { today: "2026-12-17" });
  assert.strictEqual(t.storageDays, 4);
  assert.strictEqual(t.total, 27200 + 5000 + 4 * 2285);
  T.set(c, { retrievedOn: "2026-12-15" });
  assert.strictEqual(T.totals(c, { today: "2026-12-30" }).storageDays, 2);
});

test("warnings: signs, police hearings, repossession and lien sale", () => {
  const c = {}; T.set(c, { state: "TX", towedOn: "2026-12-14", orderedBy: "property", signs: "no", lienDays: 30 });
  const w = T.warnings(c, { today: "2026-12-17" }).join(" ");
  assert.match(w, /No signs were posted/);
  assert.match(w, /lien sale/);
  assert.match(w, /2308/);
  T.set(c, { orderedBy: "repo" });
  assert.match(T.warnings(c).join(" "), /Car repossession/);
});

test("drafts carry the company, the date and the total", () => {
  const c = {}; T.set(c, { company: "Ace Towing", towedOn: "2026-12-14", plate: "ABC123", towFee: "200", paidOn: "2026-12-15", signs: "no", orderedBy: "property" });
  assert.match(T.billRequestHtml(c), /Ace Towing/);
  assert.match(T.disputeHtml(c, { today: "2026-12-15" }), /under protest/);
  assert.match(T.complaintHtml(c), /ABC123/);
  assert.match(T.smallClaimsOutlineHtml(c), /property owner/);
});

test("validation and deadlines", () => {
  const c = {};
  assert.ok(T.set(c, { orderedBy: "aliens" }).error);
  assert.ok(T.set(c, { towFee: "abc" }).error);
  T.set(c, { towedOn: "2026-12-14", hearingDays: 14, lienDays: 30 });
  const ids = T.deadlineEntries(c, { today: "2026-12-17" }).map(e => `${e.id} ${e.due}`);
  assert.deepStrictEqual(ids, ["tow-hearing 2026-12-28", "tow-lien 2027-01-13"]);
  T.set(c, { retrievedOn: "2026-12-16" });
  assert.deepStrictEqual(T.deadlineEntries(c, { today: "2026-12-17" }).map(e => e.id), ["tow-hearing"]);
});
