// Parking or traffic ticket contest (#1031)
const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("../modules/ticket-contest");

test("tickets validate", () => {
  const c = {};
  assert.match(T.addTicket(c, {}).error, /ticket number or the date/);
  assert.match(T.addTicket(c, { number: "1", kind: "boat" }).error, /kind is one of parking, camera, traffic/);
  assert.match(T.addTicket(c, { number: "1", defenses: ["luck"] }).error, /defenses are from/);
  const x = T.addTicket(c, { number: "PK1", amount: "$65", defenses: ["meter"], contestedOn: "2026-12-01" }).item;
  assert.deepEqual([x.id, x.amount, x.defenses, x.stage], ["T1", 6500, ["meter"], "contested"]);
  assert.deepEqual(T.updateTicket(c, "T1", { defense: "signs" }).item.defenses, ["meter", "signs"]);
  assert.deepEqual(T.updateTicket(c, "T1", { defense: "meter", on: false }).item.defenses, ["signs"]);
  assert.match(T.updateTicket(c, "T1", { defense: "luck" }).error, /defense is one of/);
  assert.match(T.updateTicket(c, "T9", {}).error, /No ticket/);
  assert.equal(T.removeTicket(c, "T1").ok, true);
});

test("windows, late, not mine, hearing and appeal", () => {
  const c = {};
  T.addTicket(c, { number: "A", issuedOn: "2026-12-05", amount: "65", defenses: ["meter"] });
  T.addTicket(c, { number: "B", kind: "camera", issuedOn: "2026-10-01", soldOn: "2026-09-15", dueOn: "2026-11-01" });
  T.addTicket(c, { number: "C", issuedOn: "2026-08-01", stage: "hearing", result: "upheld", decidedOn: "2026-12-01", hearingOn: "2026-12-20" });
  T.addTicket(c, { number: "D", issuedOn: "2026-12-01", contestBy: "2026-12-22" });
  const A = T.analysis(c, { today: "2026-12-18" }), r = id => A.rows.find(x => x.id === id);
  assert.deepEqual([r("T1").contestBy, r("T1").guessed, r("T1").near], ["2026-12-26", true, false]);
  assert.deepEqual([r("T2").missed, r("T2").late, r("T2").notMine, r("T2").noDefense], [true, true, true, true]);
  assert.deepEqual([r("T3").hearing, r("T3").appealBy], ["2026-12-20", "2026-12-31"]);
  assert.deepEqual([r("T4").contestBy, r("T4").guessed, r("T4").near], ["2026-12-22", false, true]);
  const w = T.warnings(c, { today: "2026-12-18" }).join(" ");
  assert.match(w, /T2: the window to contest has passed/);
  assert.match(w, /T4: contest by December 22, 2026\./);
  assert.match(w, /T3: hearing on December 20, 2026/);
  assert.match(w, /Information, not legal advice\.$/);
  assert.deepEqual(T.deadlineEntries(c, { today: "2026-12-18" }).map(e => e.id), ["tkt-T1-contest", "tkt-T2-contest", "tkt-T3-hearing", "tkt-T3-appeal", "tkt-T4-contest"]);
});

test("drafts", () => {
  const c = {};
  T.addTicket(c, { number: "PK<1>", agency: "City Parking", issuedOn: "2026-12-05", place: "Main St", amount: "65", defenses: ["sold"], soldOn: "2026-11-01" });
  const h = T.contestHtml(c, { id: "T1", name: "Pat" });
  assert.match(h, /To: City Parking/);
  assert.match(h, /Ticket PK&lt;1&gt;, written December 5, 2026 at Main St \(\$65\.00\)/);
  assert.match(h, /sold or stolen on November 1, 2026/);
  assert.match(T.hearingHtml(c), /request a hearing/);
  T.updateTicket(c, "T1", { result: "upheld", decidedOn: "2026-12-10" });
  assert.match(T.appealHtml(c), /decided December 10, 2026/);
});
