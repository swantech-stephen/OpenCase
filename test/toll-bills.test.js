// Toll bills and violation fees (#1008)
const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("../modules/toll-bills");

const base = () => { const c = {}; T.set(c, { plate: "ABC123", goneWhy: "sold", goneOn: "2026-03-01" }); return c; };

test("set and addNotice validate", () => {
  const c = base();
  assert.match(T.set(c, { goneWhy: "lost" }).error, /sold/);
  assert.match(T.set(c, { goneOn: "March" }).error, /YYYY-MM-DD/);
  assert.match(T.addNotice(c, { toll: "3" }).error, /date of travel/);
  assert.match(T.addNotice(c, { travelOn: "2026-03-05" }).error, /toll or the fees/);
  assert.match(T.addNotice(c, { travelOn: "2026-03-05", toll: "3", tag: "maybe" }).error, /yes, no or unsure/);
  assert.equal(T.addNotice(c, { number: "V1", travelOn: "2026-03-05", toll: "3" }).item.id, "N1");
  assert.match(T.addNotice(c, { number: "V1", travelOn: "2026-03-06", toll: "3" }).error, /already listed/);
  assert.match(T.updateNotice(c, "N9", {}).error, /No notice/);
  assert.match(T.updateNotice(c, "N1", { status: "gone" }).error, /status/);
  assert.equal(T.removeNotice(c, "N1").ok, true);
});

test("reasons: after sale, transponder paid, moved, fees over toll", () => {
  const c = base();
  T.set(c, { movedOn: "2026-01-01" });
  T.addNotice(c, { travelOn: "2026-03-05", toll: "3", fees: "25" });
  T.addNotice(c, { travelOn: "2026-02-05", toll: "4", tag: "yes" });
  const A = T.analysis(c, { today: "2026-04-01" }), k = id => A.rows.find(x => x.id === id).reasons.map(y => y.key);
  assert.deepEqual(k("N1"), ["gone", "moved", "fees"]);
  assert.deepEqual(k("N2"), ["tag"]);
  assert.equal(A.disputable, 2800 + 400);
  assert.deepEqual([A.afterGone, A.onTag, A.tolls, A.fees], [["N1"], ["N2"], 700, 2500]);
});

test("due soon, overdue and paid notices drop out", () => {
  const c = base();
  T.addNotice(c, { travelOn: "2026-02-01", toll: "3", dueOn: "2026-04-05" });
  T.addNotice(c, { travelOn: "2026-02-02", toll: "3", dueOn: "2026-03-01" });
  let A = T.analysis(c, { today: "2026-04-01" });
  assert.deepEqual([A.soon, A.overdue], [["N1"], ["N2"]]);
  assert.match(T.warnings(c, { today: "2026-04-01" }).join(" "), /past due/);
  T.updateNotice(c, "N2", { status: "paid" });
  A = T.analysis(c, { today: "2026-04-01" });
  assert.deepEqual([A.overdue, A.tolls], [[], 300]);
  assert.deepEqual(T.deadlineEntries(c).map(e => [e.id, e.due]), [["tol-N1", "2026-04-05"]]);
});

test("disputing records the date; drafts and the disclaimer", () => {
  const c = base();
  T.set(c, { rental: "QuickRent" });
  T.addNotice(c, { agency: "E-Toll", number: "V7", travelOn: "2026-03-05", toll: "3", fees: "25" });
  assert.match(T.updateNotice(c, "N1", { status: "disputed" }).item.disputedOn, /^\d{4}-\d{2}-\d{2}$/);
  assert.match(T.warnings(c).at(-1), /^Information, not legal advice\.$/);
  for (const h of [T.disputeHtml(c, { name: "Pat" }), T.waiveHtml(c, { name: "Pat" }), T.rentalHtml(c, { name: "Pat" })]) assert.match(h, /V7/);
  assert.match(T.disputeHtml(c), /sold or traded/);
});
