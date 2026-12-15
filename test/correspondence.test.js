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

test("someone representing themselves is named in the conference statements, and an unnamed recipient is 'the other side'", () => {
  const data = sample();
  C.add(data, { date: "2026-06-01", type: "sent", method: "Email", requests: ["documentRequests:r1"] });
  C.add(data, { date: "2026-06-05", type: "received", method: "Letter", with: "Ms. Wolf" });
  const s = C.conferenceStatements(data, [], { by: "Jane Roe", other: "the other side" }).map(x => x.sentence);
  assert.deepEqual(s, ["On 2026-06-01, Jane Roe sent an email to the other side (Our RFP 1).", "On 2026-06-05, Jane Roe received a letter from Ms. Wolf."]);
});

test("entries are cleaned: bad dates, types and request keys are dropped; update re-applies the extension", () => {
  const data = sample();
  const e = C.add(data, { date: "June 1", type: "shout", method: " ", requests: ["documentRequests:r1", "documentRequests:r1", "bogus:1", "admissions:"], followUp: "2026-13-99x" });
  assert.equal(e.date, "");
  assert.equal(e.type, "sent");
  assert.equal(e.method, "Letter");
  assert.deepEqual(e.requests, ["documentRequests:r1"]);
  assert.equal(e.followUp, "");
  assert.equal(C.update(data, "nope", {}), null);
  C.update(data, e.id, { extendedTo: "2026-10-01" });
  assert.equal(data.documentRequests[0].extendedTo, "2026-10-01");
  assert.equal(C.remove(data, "nope"), false);
});

test("follow-ups due are read-only and oldest first", () => {
  const data = sample();
  assert.deepEqual(C.followUpsDue(data, "2026-12-31"), []);
  assert.equal(data.correspondence, undefined, "a case with no log isn't given one");
  C.add(data, { date: "2026-06-01", followUp: "2026-06-20" });
  C.add(data, { date: "2026-06-02", followUp: "2026-06-10" });
  C.add(data, { date: "2026-06-03", followUp: "2026-07-10" });
  assert.deepEqual(C.followUpsDue(data, "2026-06-30").map(e => e.followUp), ["2026-06-10", "2026-06-20"]);
});

test("requests read-only don't give items new ids", () => {
  const data = sample();
  delete data.interrogatories[0].id;
  const keys = C.requests(data, { readOnly: true }).map(r => r.key);
  assert.ok(keys.includes("interrogatories:~0"));
  assert.equal(data.interrogatories[0].id, undefined);
  assert.ok(C.requests(data).some(r => r.key === `interrogatories:${data.interrogatories[0].id}`));
});
