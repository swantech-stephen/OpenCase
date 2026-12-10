// Correspondence and meet-and-confer log (issue #174)
const test = require("node:test");
const assert = require("node:assert/strict");
const C = require("../modules/correspondence");

const sample = () => ({
  partyRole: "PLAINTIFF",
  interrogatories: [{ id: "i1", text: "Identify witnesses.", response: "", servedBy: "PLAINTIFF" }],
  documentRequests: [
    { id: "r1", text: "All leases.", response: "", servedBy: "PLAINTIFF" },
    { id: "r2", text: "All invoices.", response: "", servedBy: "PLAINTIFF", extendedTo: "2026-09-01" },
    { id: "r3", text: "Your photos.", response: "", servedBy: "DEFENDANT" }
  ],
  timeline: [{ date: "2026-01-01", event: "Admit you signed the lease.", servedBy: "PLAINTIFF", status: "Pending" }, { date: "2026-01-02", event: "A plain fact." }]
});

test("requests are labelled by side and number, with lasting keys", () => {
  const data = sample();
  const labels = C.requests(data).map(r => `${r.key.split(":")[0]}|${r.label}`);
  assert.deepEqual(labels, ["interrogatories|Our Interrog. 1", "documentRequests|Our RFP 1", "documentRequests|Our RFP 2", "documentRequests|Their RFP 1", "admissions|Our RFA 1"]);
  const rfa = C.requests(data).find(r => r.kind === "admissions");
  assert.equal(C.requests(data).find(r => r.kind === "admissions").key, rfa.key, "the uid stays");
});

test("an agreed extension moves the linked requests' due dates, never earlier", () => {
  const data = sample();
  const e = C.add(data, { date: "2026-07-01", type: "conference", method: "Phone call", with: "Ms. Wolf", topic: "late RFP responses",
    requests: ["documentRequests:r1", "documentRequests:r2", "bogus:x"], extendedTo: "2026-08-15", followUp: "2026-08-16" });
  assert.deepEqual(e.requests, ["documentRequests:r1", "documentRequests:r2"]);
  assert.equal(data.documentRequests[0].extendedTo, "2026-08-15");
  assert.equal(data.documentRequests[1].extendedTo, "2026-09-01", "a later extension stays");
  C.update(data, e.id, { extendedTo: "2026-10-01" });
  assert.equal(data.documentRequests[1].extendedTo, "2026-10-01");
  assert.deepEqual(C.followUpsDue(data, "2026-08-15").length, 0);
  assert.deepEqual(C.followUpsDue(data, "2026-08-16").map(x => x.id), [e.id]);
});

test("conference statements for a certificate, filtered to the chosen requests, oldest first", () => {
  const data = sample();
  C.add(data, { date: "2026-07-10", type: "conference", method: "Phone call", with: "Ms. Wolf", topic: "deficient responses.", requests: ["documentRequests:r1"], summary: "They agreed to supplement" });
  C.add(data, { date: "2026-06-01", type: "sent", method: "Letter", with: "Ms. Wolf", topic: "deficient responses", requests: ["documentRequests:r1", "interrogatories:i1"] });
  C.add(data, { date: "2026-05-01", type: "received", method: "Email", topic: "scheduling" });
  const all = C.conferenceStatements(data);
  assert.equal(all.length, 3);
  const some = C.conferenceStatements(data, ["documentRequests:r1"]);
  assert.deepEqual(some.map(s => s.sentence), [
    "On 2026-06-01, counsel sent a letter to Ms. Wolf regarding deficient responses (Our RFP 1).",
    "On 2026-07-10, counsel conferred with Ms. Wolf by phone call regarding deficient responses (Our RFP 1). They agreed to supplement."
  ]);
  assert.equal(C.sorted(data)[0].date, "2026-07-10");
  assert.ok(C.remove(data, C.sorted(data)[0].id));
  assert.equal(C.list(data).length, 2);
});
