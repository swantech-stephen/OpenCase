const test = require("node:test");
const assert = require("node:assert");
const P = require("../modules/police-report");
const DeadlineRules = require("../modules/deadline-rules");

test("report, errors, requests, validation and warnings", () => {
  const c = {};
  assert.ok(P.set(c, { incidentOn: "Friday" }).error);
  assert.ok(P.set(c, { kind: "ufo" }).error);
  assert.ok(P.set(c, { myRole: "judge" }).error);
  assert.ok(P.addError(c, { should: " " }).error);
  assert.ok(P.addError(c, { kind: "vibes", should: "x" }).error);
  assert.ok(P.addRequest(c, { what: "magic" }).error);
  let w = P.warnings(c).join(" ");
  assert.match(w, /report number/); assert.match(w, /copy of the report first/); assert.match(w, /Public records requests/); assert.match(w, /Information, not legal advice\.$/);
  P.set(c, { agency: "City PD", reportNo: "24-1001", kind: "crash", myRole: "driver", state: "ny" });
  assert.strictEqual(P.read(c).state, "NY");
  const x = P.addError(c, { kind: "vehicle", says: "Plate ABC123", should: "Plate ABC128" }).error_item;
  assert.strictEqual(x.id, "E1");
  w = P.warnings(c).join(" ");
  assert.match(w, /factual errors/); assert.match(w, /Attach proof/); assert.match(w, /Insurers rely/);
  assert.ok(P.attachProof(c, ["u1"], "E9").error);
  P.attachProof(c, ["u1", "u1"], "E1");
  assert.deepStrictEqual(P.read(c).errors[0].proof, ["u1"]);
  const r = P.addRequest(c, { what: "copy", sentOn: "2027-01-04", fee: "15" }).request;
  assert.deepStrictEqual([r.id, r.fee], ["R1", 1500]);
  assert.deepStrictEqual(DeadlineRules.list(c).filter(e => e.kind === "police-report").map(e => [e.id, e.due]), [["plr-follow-R1", "2027-01-18"]]);
  assert.match(P.warnings(c, { today: "2027-01-20" }).join(" "), /No answer to "Copy of the report"/);
  P.updateRequest(c, "R1", { answer: "Received the copy by email", answeredOn: "2027-01-10" });
  assert.strictEqual(P.read(c).gotCopyOn, "2027-01-10");
  assert.strictEqual(P.deadlineEntries(c).length, 0);
  assert.ok(P.updateRequest(c, "R9", {}).error);
  assert.ok(P.removeError(c, "E9").error);
  P.set(c, { myRole: "accused" });
  assert.match(P.warnings(c).join(" "), /lawyer/);
});

test("drafts", () => {
  const c = {};
  P.set(c, { agency: "City <PD>", reportNo: "24-1001", officer: "Lee", badge: "77", incidentOn: "2026-12-01", myRole: "victim" });
  P.addError(c, { kind: "witness", should: "Witness Jo Park saw the car run the light" });
  P.attachProof(c, ["u1"], "E1");
  assert.match(P.copyHtml(c, {}), /City &lt;PD&gt;, Records Unit/);
  assert.match(P.copyHtml(c, {}), /Officer Lee #77/);
  const sup = P.supplementHtml(c, { label: () => "Ex. 4 witness card" });
  assert.match(sup, /Jo Park/); assert.match(sup, /Ex\. 4 witness card/); assert.match(sup, /true to the best/);
  const cor = P.correctionHtml(c, { label: () => "Ex. 4" });
  assert.match(cor, /A witness is missing/); assert.match(cor, /Proof: Ex\. 4/);
});
