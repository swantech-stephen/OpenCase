// Will or estate dispute as an heir (#1039)
const test = require("node:test");
const assert = require("node:assert/strict");
const E = require("../modules/estate-dispute");

test("record and concerns validate", () => {
  const c = {};
  assert.match(E.set(c, { diedOn: "last May" }).error, /diedOn should be/);
  assert.equal(E.set(c, { decedent: "Ann Lee", contestDays: "120", laterWill: "yes" }).record.contestDays, 120);
  assert.match(E.addConcern(c, { note: "" }).error, /note is required/);
  assert.match(E.addConcern(c, { note: "x", kind: "greed" }).error, /kind is one of/);
  assert.equal(E.addConcern(c, { kind: "capacity", note: "Dementia diagnosis in 2025" }).item.id, "K1");
  assert.match(E.removeConcern(c, "K4").error, /No concern K4/);
  assert.equal(E.removeConcern(c, "K1").ok, true);
});

test("contest deadline, overdue filings, late-signed will", () => {
  const c = {}, today = "2026-12-18";
  E.set(c, { decedent: "Ann Lee", court: "Probate Court", noticeOn: "2026-12-01", diedOn: "2026-10-01", willDated: "2026-08-15", inventoryDue: "2026-12-10" });
  let A = E.analysis(c, { today });
  assert.deepEqual([A.noRule, A.contestBy, A.inventoryLate, A.lateSigned], [true, "", true, true]);
  E.set(c, { contestDays: "30" });
  A = E.analysis(c, { today });
  assert.deepEqual([A.contestBy, A.contestLeft, A.contestNear], ["2026-12-31", 13, true]);
  E.addConcern(c, { kind: "influence", note: "Caregiver arranged the lawyer" });
  const w = E.warnings(c, { today }).join("\n");
  for (const s of ["December 31, 2026 (13 days left)", "inventory was due December 10, 2026", "within six months of death", "A will contest usually needs", "Information, not legal advice."]) assert.ok(w.includes(s), s);
  E.set(c, { accountingDue: "2027-01-15" });
  assert.deepEqual(E.deadlineEntries(c, { today }).map(e => [e.id, e.due]), [["esd-contest", "2026-12-31"], ["esd-accounting", "2027-01-15"]]);
  assert.equal(E.analysis(c, { today: "2027-01-05" }).contestPassed, true);
});

test("drafts", () => {
  const c = {};
  E.set(c, { decedent: "Ann <Lee>", court: "Fulton Probate", caseNumber: "P-123", executor: "Bo Lee", diedOn: "2026-10-01", willDated: "2026-08-15", share: "Nothing; I'm her daughter", noticeOn: "2026-12-01", contestDays: "30", accountingDue: "2026-12-01" });
  E.addConcern(c, { kind: "influence", note: "Caregiver arranged the lawyer" });
  assert.match(E.recordsHtml(c, { name: "Pat" }), /Bo Lee[\s\S]*Ann &lt;Lee&gt;, case P-123, Fulton Probate[\s\S]*copy of the will[\s\S]*Pat/);
  assert.match(E.accountingHtml(c, { today: "2026-12-18" }), /accounting was due December 1, 2026/);
  const o = E.objectionHtml(c, { today: "2026-12-18" });
  for (const s of ["dated August 15, 2026", "Nothing; I'm her daughter", "Undue influence: Caregiver", "time to file ends December 31, 2026"]) assert.ok(o.includes(s.replace("'", "&#39;")), s);
});
