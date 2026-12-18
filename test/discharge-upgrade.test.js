// Military discharge upgrade (#1037)
const test = require("node:test");
const assert = require("node:assert/strict");
const D = require("../modules/discharge-upgrade");

test("service and applications validate", () => {
  const c = {};
  assert.match(D.set(c, { branch: "militia" }).error, /branch is one of/);
  assert.match(D.set(c, { characterization: "bad" }).error, /characterization is one of/);
  assert.match(D.set(c, { conditions: { flu: true } }).error, /conditions are ptsd, tbi, mh, mst/);
  assert.deepEqual(D.set(c, { conditions: { ptsd: true }, records: { dd214: "yes" } }).record.records, { dd214: true, str: false, ompf: false, va: false });
  assert.match(D.addApplication(c, { board: "court" }).error, /board is drb or bcmr/);
  assert.equal(D.addApplication(c, { board: "drb", filedOn: "2026-01-02" }).item.id, "A1");
  assert.equal(D.updateApplication(c, "A1", { result: "denied" }).item.result, "denied");
  assert.match(D.updateApplication(c, "A9", {}).error, /No application A9/);
  assert.equal(D.removeApplication(c, "A1").ok, true);
});

test("15-year limit, court-martial, liberal consideration, denial", () => {
  const today = "2026-12-18", c = {};
  D.set(c, { branch: "marines", separatedOn: "2012-03-01", characterization: "oth", conditions: { ptsd: true } });
  let A = D.analysis(c, { today });
  assert.deepEqual([A.drbBy, A.drbOpen, A.drbSoon, A.board, A.boardName, A.form, A.liberal], ["2027-03-01", true, true, "drb", "Naval Discharge Review Board", "DD Form 293", true]);
  const w = D.warnings(c, { today }).join("\n");
  for (const s of ["limit is March 1, 2027", "PTSD", "liberal consideration", "Standard Form 180", "Information, not legal advice."]) assert.ok(w.includes(s), s);
  assert.deepEqual(D.deadlineEntries(c, { today }).map(e => [e.id, e.due]), [["dsu-drb", "2027-03-01"]]);
  D.addApplication(c, { board: "drb", result: "denied" });
  A = D.analysis(c, { today });
  assert.deepEqual([A.board, A.boardName], ["bcmr", "Board for Correction of Naval Records"]);
  assert.match(D.warnings(c, { today }).join("\n"), /Review Board denied it/);
  const old = {};
  D.set(old, { branch: "army", separatedOn: "2005-01-01" });
  assert.match(D.warnings(old, { today }).join("\n"), /More than 15 years[\s\S]*Army Board for Correction/);
  assert.deepEqual(D.deadlineEntries(old, { today }), []);
  const cm = {};
  D.set(cm, { separatedOn: "2020-01-01", characterization: "bcd", courtMartial: true });
  assert.equal(D.analysis(cm, { today }).board, "bcmr");
  assert.match(D.warnings(cm, { today }).join("\n"), /court-martial/);
  assert.deepEqual(D.deadlineEntries(cm, { today }), []);
});

test("drafts", () => {
  const c = {};
  D.set(c, { branch: "army", separatedOn: "2015-06-01", characterization: "general", reason: "Misconduct <minor>", conditions: { tbi: true }, records: { dd214: true } });
  assert.match(D.recordsHtml(c, { name: "Pat" }), /Standard Form 180[\s\S]*Misconduct &lt;minor&gt;[\s\S]*Service treatment records[\s\S]*Pat/);
  assert.match(D.statementHtml(c), /Traumatic brain injury[\s\S]*liberal consideration[\s\S]*Army Discharge Review Board \(DD Form 293\)/);
  assert.match(D.applicationHtml(c), /Army Discharge Review Board[\s\S]*Hagel, Kurta and Wilkie/);
});
