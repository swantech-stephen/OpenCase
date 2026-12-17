const test = require("node:test");
const assert = require("node:assert");
const F = require("../modules/fair-housing");

test("record: bases, events in order, accommodations", () => {
  const c = {};
  assert.ok(F.set(c, { bases: ["nope"] }).error);
  F.set(c, { provider: "Oak Apartments", bases: ["disability"] });
  F.toggleBasis(c, "familial-status"); F.toggleBasis(c, "disability");
  assert.deepStrictEqual(F.read(c).bases, ["familial-status"]);
  F.addEvent(c, { date: "2026-10-05", note: "Agent said no kids on the second floor" });
  F.addEvent(c, { date: "2026-09-01", note: "Saw the ad" });
  assert.deepStrictEqual(F.read(c).events.map(e => e.date), ["2026-09-01", "2026-10-05"]);
  assert.ok(F.addEvent(c, { date: "2026-10-05" }).error);
  const a = F.addAccommodation(c, { what: "Assistance animal", askedOn: "2026-11-01" }).accommodation;
  assert.strictEqual(a.answer, "pending");
  assert.ok(F.updateAccommodation(c, a.id, { answer: "maybe" }).error);
  assert.ok(F.removeAccommodation(c, a.id).ok);
});

test("windows count from the latest act, including a denial", () => {
  const c = {};
  F.addEvent(c, { date: "2026-03-10", note: "Refused to show the unit" });
  const a = F.addAccommodation(c, { what: "Reserved parking", askedOn: "2026-04-01" }).accommodation;
  assert.deepStrictEqual(F.dates(c), { lastAct: "2026-03-10", hudBy: "2027-03-10", suitBy: "2028-03-10", followUps: [{ id: a.id, what: "Reserved parking", by: "2026-04-11" }] });
  F.updateAccommodation(c, a.id, { answer: "denied", answeredOn: "2026-04-20" });
  assert.strictEqual(F.dates(c).hudBy, "2027-04-20");
  assert.deepStrictEqual(F.dates(c).followUps, []);
  assert.deepStrictEqual(F.deadlineEntries(c, { today: "2026-05-01" }).map(e => e.id), ["fh-hud", "fh-suit"]);
  F.set(c, { hudOn: "2026-05-02" });
  assert.deepStrictEqual(F.deadlineEntries(c, { today: "2026-05-01" }).map(e => e.id), ["fh-suit"]);
});

test("warnings", () => {
  const c = {};
  F.addAccommodation(c, { what: "Transfer to ground floor", askedOn: "2026-12-01" });
  F.addEvent(c, { date: "2026-12-01", note: "Asked" });
  let w = F.warnings(c, { today: "2026-12-17" }).join(" ");
  assert.match(w, /Pick the protected trait/);
  assert.match(w, /no answer after 10 days/);
  assert.match(w, /witness/);
  F.set(c, { retaliationOn: "2026-12-15", retaliationNote: "Rent raised $200" });
  F.updateAccommodation(c, F.read(c).accommodations[0].id, { answer: "denied", answeredOn: "2026-12-10" });
  w = F.warnings(c, { today: "2026-12-17" }).join(" ");
  assert.match(w, /3604\(f\)\(3\)\(B\)/);
  assert.match(w, /3617/);
});

test("drafts", () => {
  const c = {};
  F.set(c, { provider: "Oak Apartments", address: "12 Elm St", bases: ["disability"], retaliationOn: "2026-12-15", retaliationNote: "Notice to vacate" });
  const a = F.addAccommodation(c, { what: "Assistance animal", need: "Helps with anxiety attacks", askedOn: "2026-12-01" }).accommodation;
  F.addEvent(c, { date: "2026-12-05", note: "Manager said no animals, period", witness: "Neighbor J." });
  assert.match(F.accommodationRequestHtml(c, a.id, { name: "Pat Doe" }), /reasonable accommodation[\s\S]*Assistance animal[\s\S]*Pat Doe/);
  assert.match(F.followUpHtml(c, a.id), /December 1, 2026/);
  const hud = F.hudOutlineHtml(c);
  assert.match(hud, /Oak Apartments[\s\S]*Disability[\s\S]*Neighbor J\.[\s\S]*Notice to vacate/);
  assert.match(F.retaliationNoteHtml(c), /Asked for: Assistance animal[\s\S]*Notice to vacate/);
});
