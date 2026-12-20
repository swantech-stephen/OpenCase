// Care visits (#1236): visits logged, matched with Medical bills and EOBs, and the gaps listed
const test = require("node:test");
const assert = require("node:assert/strict");
const CareVisits = require("../modules/care-visits");

const caseWith = () => ({ medicalBills: { bills: [
  { id: "MB1", provider: "Valley Physical Therapy, LLC", serviceOn: "2026-03-02", lines: [] },
  { id: "MB2", provider: "County Imaging Center", serviceOn: "", lines: [{ date: "04/10/2026", amount: 90000 }] },
  { id: "MB3", provider: "Lakeside Ambulance", serviceOn: "2026-01-15", lines: [] }
], readings: [{ id: "R1", kind: "eob", provider: "Mercy Hospital" }, { id: "R2", kind: "eob", provider: "Valley Physical Therapy" }, { id: "R3", kind: "bill", provider: "Nobody" }] } });

test("a visit needs a date and a provider; the same visit twice is refused", () => {
  const c = caseWith();
  assert.match(CareVisits.add(c, { provider: "Dr. Lee" }).error, /When was the visit/);
  assert.match(CareVisits.add(c, { on: "2026-03-02" }).error, /Who was the visit/);
  const a = CareVisits.add(c, { on: "3/2/2026", provider: "Valley Physical Therapy", kind: "pt", what: "Evaluation", paid: "40.00", nextOn: "2026-03-09", nextTime: "9:30", miles: "12.34" });
  assert.equal(a.visit.id, "CV1");
  assert.equal(a.visit.on, "2026-03-02");
  assert.equal(a.visit.paid, 4000);
  assert.equal(a.visit.miles, 12.3);
  assert.match(CareVisits.add(c, { on: "2026-03-02", provider: "valley physical therapy llc", kind: "pt" }).error, /already logged/);
  assert.equal(CareVisits.add(c, { on: "2026-03-02", provider: "Valley Physical Therapy", kind: "weird" }).visit.kind, "other");
});

test("visits are matched with bills by provider and date of service; the gaps are listed", () => {
  const c = caseWith();
  CareVisits.add(c, { on: "2026-03-03", provider: "Valley Physical Therapy", kind: "pt" });   // MB1, a day off
  CareVisits.add(c, { on: "2026-04-10", provider: "County Imaging", kind: "imaging" });         // MB2 by a line's date
  CareVisits.add(c, { on: "2026-02-01", provider: "Dr. Ana Ruiz", kind: "doctor" });            // no bill, 60+ days
  CareVisits.add(c, { on: "2026-05-20", provider: "Dr. Ana Ruiz", kind: "doctor" });            // no bill yet, recent
  const m = CareVisits.matchBills(c, { today: "2026-06-01" });
  assert.deepEqual(m.rows.map(r => r.status), ["no-bill", "billed", "billed", "waiting"]);
  assert.equal(m.rows[1].bill.id, "MB1");
  assert.equal(m.rows[2].bill.id, "MB2");
  assert.deepEqual(m.billNoVisit.map(b => b.id), ["MB3"]);
  assert.deepEqual(m.eobNoBill.map(r => r.id), ["R1"]);
  const s = CareVisits.summary(c, { today: "2026-06-01" });
  assert.equal(s.visits, 4); assert.equal(s.providers, 3); assert.equal(s.noBill, 1);
  assert.match(CareVisits.timelineText(c, { today: "2026-06-01" }), /2026-02-01 · Dr\. Ana Ruiz · Doctor · no bill yet/);
});

test("providers come from visits, bills and EOBs once each; the next appointment is a calendar entry", () => {
  const c = caseWith();
  const { visit } = CareVisits.add(c, { on: "2026-03-02", provider: "Valley Physical Therapy", kind: "pt", nextOn: "2026-03-09", nextTime: "09:30", nextWhat: "PT session 2" });
  assert.deepEqual(CareVisits.providers(c), ["County Imaging Center", "Lakeside Ambulance", "Mercy Hospital", "Nobody", "Valley Physical Therapy"].filter(n => n !== "Nobody"));
  assert.deepEqual(CareVisits.calendarEvent(visit), { title: "Appointment: Valley Physical Therapy (PT session 2)", date: "2026-03-09", time: "09:30", type: "Appointment", notes: "Set at the 2026-03-02 visit (CV1)." });
  assert.equal(CareVisits.upcoming(c, { today: "2026-03-05" }).length, 1);
  assert.equal(CareVisits.upcoming(c, { today: "2026-03-10" }).length, 0);
  assert.ok(CareVisits.sameProvider("Dr. Ana Ruiz, MD", "ana ruiz"));
  assert.ok(!CareVisits.sameProvider("Mercy", "Mercy Hospital West"), "too short to match by part");
});

test("the proof packet finds care visits and recovery diary days", () => {
  const ProofPacket = require("../modules/proof-packet");
  const c = caseWith();
  CareVisits.add(c, { on: "2026-03-02", provider: "Valley Physical Therapy", kind: "pt", what: "Shoulder evaluation", paid: "40" });
  c.recoveryDiary = [{ id: "RD1", on: "2026-03-03", pain: 7, couldnt: "lift my shoulder", photos: [] }];
  const found = ProofPacket.find(c, { query: "shoulder" });
  assert.deepEqual(found.map(r => [r.kind, r.date]), [["care", "2026-03-02"], ["diary", "2026-03-03"]]);
  assert.equal(found[0].amount, -4000);
});
