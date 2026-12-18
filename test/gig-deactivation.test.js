const test = require("node:test");
const assert = require("node:assert");
const G = require("../modules/gig-deactivation");
const DeadlineRules = require("../modules/deadline-rules");

test("account, reason, evidence, money and warnings", () => {
  const c = {};
  assert.ok(G.set(c, { work: "pirate" }).error);
  assert.ok(G.set(c, { reasonKind: "vibes" }).error);
  assert.ok(G.set(c, { arbitration: "maybe" }).error);
  assert.ok(G.set(c, { jobs: "lots" }).error);
  assert.ok(G.set(c, { deactivatedOn: "Friday" }).error);
  assert.ok(G.addEvidence(c, { what: "" }).error);
  G.set(c, { platform: "RideCo", work: "rideshare", deactivatedOn: "2027-03-01", reasonKind: "background", held: "640", weekly: "800", jobs: "2100" });
  let w = G.warnings(c, { today: "2027-03-02" }).join(" ");
  assert.match(w, /estimated 2027-03-31/); assert.match(w, /copy of the report/); assert.match(w, /\$640\.00 are being held/); assert.match(w, /arbitration clause/); assert.match(w, /Seattle/); assert.match(w, /Misclassification/); assert.match(w, /Information, not legal advice\.$/);
  const A = G.analysis(c, { today: "2027-03-16" });
  assert.deepStrictEqual([A.weeksOut, A.lost], [2, 160000]);
  assert.match(G.warnings(c, { today: "2027-04-02" }).join(" "), /has passed/);
  G.set(c, { reasonKind: "unknown", arbitration: "no", work: "freelance" });
  w = G.warnings(c).join(" ");
  assert.match(w, /specific reason/); assert.doesNotMatch(w, /arbitration clause/); assert.doesNotMatch(w, /Misclassification/);
  G.addEvidence(c, { on: "2027-02-28", what: "Dashcam shows no incident" });
  assert.strictEqual(G.addEvidence(c, { what: "Rider apologized by text" }).item.id, "E2");
  assert.ok(G.removeEvidence(c, "E9").error);
});

test("deadlines and drafts", () => {
  const c = {};
  G.set(c, { platform: "Dash <Co>", accountId: "me@x.com", deactivatedOn: "2027-05-01", appealDays: "14", dataAskedOn: "2027-05-02", reason: "Too many late orders", reasonKind: "complaint", rating: "4.9", jobs: "3000", startedOn: "2024-01-15", held: "120" });
  G.addEvidence(c, { on: "2027-04-30", what: "Restaurant was 40 minutes late" });
  assert.deepStrictEqual(DeadlineRules.list(c).filter(e => e.kind === "gig-deactivation").map(e => [e.id, e.due]).sort(), [["gig-appeal", "2027-05-15"], ["gig-data", "2027-06-16"]]);
  assert.match(G.warnings(c, { today: "2027-06-17" }).join(" "), /No data by 2027-06-16/);
  const a = G.appealHtml(c, { today: "2027-05-02" });
  assert.match(a, /Dash &lt;Co&gt;/); assert.match(a, /3,000 jobs/); assert.match(a, /“Too many late orders”/); assert.match(a, /40 minutes late/);
  assert.match(G.dataHtml(c, {}), /automated system/);
  assert.match(G.paymentHtml(c, { today: "2027-05-02" }), /\$120\.00 .* May 16, 2027/);
  G.set(c, { appealSentOn: "2027-05-03", dataGotOn: "2027-05-20" });
  assert.strictEqual(DeadlineRules.list(c).filter(e => e.kind === "gig-deactivation").length, 0);
});
