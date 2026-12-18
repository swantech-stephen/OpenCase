// Housing voucher or public housing termination hearing (#1038)
const test = require("node:test");
const assert = require("node:assert/strict");
const H = require("../modules/housing-hearing");

test("record and points validate", () => {
  const c = {};
  assert.match(H.set(c, { program: "condo" }).error, /program is one of/);
  assert.match(H.set(c, { outcome: "won" }).error, /outcome is one of/);
  assert.match(H.set(c, { noticeOn: "Monday" }).error, /noticeOn should be/);
  assert.equal(H.set(c, { authority: "City PHA", vawa: "yes", requestDays: "14 days" }).record.requestDays, 14);
  assert.equal(H.read(c).vawa, true);
  assert.match(H.addPoint(c, { note: "" }).error, /note is required/);
  assert.match(H.addPoint(c, { note: "x", kind: "rumor" }).error, /kind is one of/);
  assert.equal(H.addPoint(c, { note: "Hospitalized during recert" }).item.id, "P1");
  assert.match(H.removePoint(c, "P7").error, /No point P7/);
  assert.equal(H.removePoint(c, "P1").ok, true);
});

test("request deadline, vague notice, file, VAWA and accommodation", () => {
  const c = {}, today = "2026-12-18";
  H.set(c, { authority: "City PHA", noticeOn: "2026-12-10", reasons: "Unreported income", disability: true });
  const A = H.analysis(c, { today });
  assert.deepEqual([A.requestBy, A.requestLeft, A.requestNear, A.vagueNotice, A.accommodationOpen], ["2026-12-20", 2, true, true, true]);
  const w = H.warnings(c, { today }).join("\n");
  for (const s of ["December 20, 2026 (2 days left)", "without reasons or the rule", "reasonable accommodation", "Information, not legal advice."]) assert.ok(w.includes(s), s);
  assert.deepEqual(H.deadlineEntries(c, { today }).map(e => [e.id, e.due]), [["phh-request", "2026-12-20"]]);
  H.set(c, { requestedOn: "2026-12-12", hearingOn: "2026-12-22", ruleCited: "24 CFR 982.552", vawa: true });
  const B = H.analysis(c, { today });
  assert.deepEqual([B.requestBy, B.vagueNotice, B.hearingLeft, B.fileNotSeen], ["", false, 4, true]);
  assert.match(H.warnings(c, { today }).join("\n"), /in 4 days and you haven't reviewed your file[\s\S]*Violence Against Women Act/);
  assert.deepEqual(H.deadlineEntries(c, { today }).map(e => e.id).sort(), ["phh-hearing"]);
  H.set(c, { noticeOn: "2026-11-01", requestedOn: "" });
  assert.equal(H.analysis(c, { today }).requestPassed, true);
});

test("drafts", () => {
  const c = {};
  H.set(c, { authority: "City <PHA>", program: "public", noticeOn: "2026-12-10", reasons: "Guest staying over", hearingOn: "2026-12-30", vawa: true, disability: true });
  H.addPoint(c, { kind: "theirs", note: "Neighbor complaint is about another unit" });
  H.addPoint(c, { kind: "ours", note: "Lease shows only me and my son" });
  H.addPoint(c, { kind: "mitigation", note: "Guest was removed in November" });
  const req = H.requestHtml(c, { name: "Pat", today: "2026-12-12" });
  for (const s of ["City &lt;PHA&gt;", "public housing assistance will end", "does not state the specific reasons", "Violence Against Women Act", "reasonable accommodation", "Pat"]) assert.ok(req.includes(s), s);
  assert.match(H.fileHtml(c), /set for December 30, 2026[\s\S]*Guest staying over/);
  const st = H.statementHtml(c);
  for (const s of ["Responses to the authority's evidence", "another unit", "My evidence", "Guest was removed", "reversed"]) assert.ok(st.includes(s), s);
});
