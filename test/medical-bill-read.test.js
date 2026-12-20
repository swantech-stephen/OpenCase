// Read medical bills and EOBs (#1189)
const test = require("node:test");
const assert = require("node:assert");
const R = require("../modules/medical-bill-read");
const MB = require("../modules/medical-bills");

const BILL = "Mercy General Hospital\nItemized Statement\nAccount #: MG-55821\nDate of service 03/01/2026\n03/01/2026 85025 CBC with differential 1 $48.00\n03/01/2026 71046 Chest x-ray 2 views $310.00\n03/01/2026 71046 Chest x-ray 2 views $310.00\n03/01/2026 0450 Emergency room level 4 $1,850.00\nTotal charges $2,518.00\nAmount due $2,518.00";
const EOB = "ACME HEALTH PLAN\nExplanation of Benefits - THIS IS NOT A BILL\nProvider: Mercy General Hospital\nClaim number: 9988776\nDate Service Billed Allowed Plan paid You owe\n03/01/2026 85025 CBC 48.00 22.00 17.60 4.40\n03/01/2026 71046 Chest x-ray 310.00 120.00 96.00 24.00\n03/01/2026 0450 ER visit 1,850.00 900.00 720.00 180.00";

test("docKind tells a bill from an EOB, and ignores pages without amounts", () => {
  assert.equal(R.docKind(BILL), "bill");
  assert.equal(R.docKind(EOB), "eob");
  assert.equal(R.docKind("Dear patient, your appointment is Tuesday."), "");
});

test("readText: a bill's lines with codes, quantities dropped, totals left out", () => {
  const r = R.readText(BILL);
  assert.equal(r.kind, "bill");
  assert.equal(r.provider, "Mercy General Hospital");
  assert.equal(r.account, "MG-55821");
  assert.deepEqual(r.lines.map(l => [l.date, l.code, l.description, l.billed]), [
    ["2026-03-01", "85025", "CBC with differential", 4800],
    ["2026-03-01", "71046", "Chest x-ray 2 views", 31000],
    ["2026-03-01", "71046", "Chest x-ray 2 views", 31000],
    ["2026-03-01", "0450", "Emergency room level 4", 185000]
  ]);
});

test("readText: an EOB's columns", () => {
  const r = R.readText(EOB);
  assert.equal(r.kind, "eob");
  assert.equal(r.provider, "Mercy General Hospital");
  assert.deepEqual(r.lines[2], { date: "2026-03-01", code: "0450", description: "ER visit", billed: 185000, allowed: 90000, insPaid: 72000, owes: 18000, remark: "" });
});

test("fromModel cleans the reply; lines with no amount or nothing to name them are dropped", () => {
  const r = R.fromModel({ kind: "eob", provider: " Dr. Lee ", lines: [{ date: "3/2/26", code: "99213", description: "Office visit", billed: 150, owes: "$30.00" }, { date: "3/2/26", description: "" }, { date: "x", description: "No money" }, null] });
  assert.equal(r.kind, "eob"); assert.equal(r.provider, "Dr. Lee");
  assert.deepEqual(r.lines, [{ date: "2026-03-02", code: "99213", description: "Office visit", billed: 15000, allowed: null, insPaid: null, owes: 3000, remark: "" }]);
  assert.deepEqual(R.fromModel(null), { kind: "", provider: "", account: "", lines: [] });
});

test("readings: add, edit, confirm a bill and its EOB, match them, checks, undo", () => {
  const c = {};
  const b = R.addReading(c, { exhibitUid: "u1", cite: "Exhibit 4, Pg 1", ...R.readText(BILL) }).reading;
  const e = R.addReading(c, { exhibitUid: "u2", cite: "Exhibit 5, Pg 1", ...R.readText(EOB) }).reading;
  assert.equal(R.readings(c).length, 2);
  // reading the same page again refreshes it
  assert.equal(R.addReading(c, { exhibitUid: "u1", cite: "Exhibit 4, Pg 1", ...R.readText(BILL) }).reading.id, b.id);
  assert.equal(R.readings(c).length, 2);
  assert.match(R.updateReading(c, b.id, { line: { index: 0, field: "date", value: "nope" } }).error, /date/);
  R.updateReading(c, b.id, { line: { index: 0, field: "billed", value: "$48.00" } });

  assert.match(R.confirm(c, b.id).bill.provider, /Mercy/);
  assert.equal(MB.bills(c).length, 1);
  assert.equal(MB.bills(c)[0].lines.length, 4);
  assert.equal(MB.bills(c)[0].lines[0].cite, "Exhibit 4, Pg 1");
  R.confirm(c, e.id);
  assert.equal(MB.bills(c).length, 1, "the EOB joins the same provider's bill");
  const bill = MB.bills(c)[0];
  const m = R.match(bill);
  assert.equal(m.share, 20840);
  assert.equal(m.pairs.filter(p => p.eob).length, 3);
  const text = R.checks(bill).map(x => x.text).join("\n");
  assert.match(text, /appears twice on the bill/);
  assert.match(text, /balance on the bill \(\$2,518\.00\) is more than the patient share on the explanation of benefits \(\$208\.40\)/);
  assert.match(text, /no matching line on the explanation of benefits/);
  assert.match(R.updateReading(c, b.id, { provider: "x" }).error, /Undo/);

  // Damages: the patient share where matched, else what was billed, each with its pages
  const d = R.toDamages(c, bill.id, { use: "owes" }).added;
  assert.deepEqual(d.map(x => x.amount), [440, 2400, 31000, 18000]);
  assert.equal(d[0].cite, "Exhibit 4, Pg 1; Exhibit 5, Pg 1");
  assert.equal(d[0].category, "Medical expenses");
  assert.equal(R.toDamages(c, bill.id).added.length, 0, "not added twice");

  R.unconfirm(c, b.id);
  assert.equal(MB.bills(c)[0].lines.length, 0);
  assert.ok(R.removeReading(c, e.id));
  assert.equal((MB.bills(c)[0].eob || []).length, 0);
});

test("confirm needs a provider, lines and dates", () => {
  const c = {};
  const r = R.addReading(c, { cite: "Exhibit 1", kind: "bill", lines: [] }).reading;
  assert.match(R.confirm(c, r.id).error, /Who is it from/);
  R.updateReading(c, r.id, { provider: "Clinic" });
  assert.match(R.confirm(c, r.id).error, /No lines/);
  R.updateReading(c, r.id, { line: { index: 0, field: "description", value: "Visit" } });
  R.updateReading(c, r.id, { line: { index: 0, field: "billed", value: "90" } });
  assert.match(R.confirm(c, r.id).error, /date of service/);
  assert.match(R.addReading(c, {}).error, /Which exhibit/);
});

test("EOB remark codes: read with their legend, denied lines listed, a health appeal's fields filled in (#1227)", () => {
  const R = require("../modules/medical-bill-read");
  const page = [
    "Explanation of Benefits — THIS IS NOT A BILL",
    "Provider: Riverbend Imaging",
    "Claim number: CLM-55821",
    "03/02/2026 70553 MRI brain w/ and w/o contrast 2,400.00 0.00 0.00 0.00 CO-50",
    "03/02/2026 99213 Office visit 180.00 120.00 96.00 24.00 PR-2",
    "03/09/2026 97110 Therapeutic exercise 90.00 0.00 0.00 90.00 Denied - no prior authorization N54",
    "CO-50: These are non-covered services because this is not deemed a medical necessity by the payer.",
    "PR-2: Coinsurance amount.",
    "N54: Claim information is inconsistent with pre-certified/authorized services."
  ].join("\n");
  const r = R.readText(page);
  assert.equal(r.kind, "eob");
  assert.equal(r.lines.length, 3);
  assert.equal(r.account, "CLM-55821", "an EOB's claim number");
  assert.equal(r.lines[0].code, "70553");
  assert.equal(r.lines[0].billed, 240000);
  assert.match(r.lines[0].remark, /^CO-50 These are non-covered services/);
  assert.equal(r.lines[0].description, "MRI brain w/ and w/o contrast");
  assert.equal(r.lines[1].remark, "PR-2 Coinsurance amount.");
  assert.match(r.lines[2].remark, /^N54 Claim information/);
  assert.equal(r.lines[2].owes, 9000);

  const caseData = {};
  const MB = require("../modules/medical-bills");
  R.addReading(caseData, { exhibitUid: "x1", cite: "Ex. 4 p. 1", kind: "eob", provider: "Riverbend Imaging", account: "CLM-55821", lines: r.lines });
  const done = R.confirm(caseData, "R1");
  assert.ok(!done.error, done.error);
  const d = R.denials(caseData);
  assert.deepEqual(d.map(x => x.code), ["70553", "97110"], "coinsurance (PR-2) is not a denial");
  const f = R.appealFields(d[0]);
  assert.equal(f.request, "claim");
  assert.equal(f.provider, "Riverbend Imaging");
  assert.match(f.item, /MRI brain .*\(70553\) on 2026-03-02/);
  assert.match(f.reason, /CO-50/);
  assert.match(f.notes, /Claim number: CLM-55821\. Billed \$2,400\.00\. Explanation of benefits: Ex\. 4 p\. 1\./);
  const H = require("../modules/health-appeal");
  assert.ok(!H.set(caseData, f).error);
  assert.equal(H.read(caseData).reason, f.reason);
  assert.ok(MB.bills(caseData).length === 1);
  // a line the plan paid is never a denial, whatever its remark
  assert.equal(R.isDenied({ insPaid: 5000, remark: "CO-45 Charge exceeds fee schedule" }), false);
  assert.equal(R.isDenied({ insPaid: 0, remark: "CO-45 Charge exceeds fee schedule" }), true);
  // the model's remark is kept
  assert.equal(R.fromModel({ kind: "eob", lines: [{ date: "2026-01-02", description: "X-ray", billed: 50, remark: "CO-97 Bundled" }] }).lines[0].remark, "CO-97 Bundled");
});
