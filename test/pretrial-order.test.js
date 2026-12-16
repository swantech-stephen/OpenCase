const test = require("node:test");
const assert = require("node:assert/strict");
const PO = require("../modules/pretrial-order");
const B = require("../modules/case-board");
const ST = require("../modules/stipulations");
const { DEMO_CASES } = require("../modules/demo-cases");

const sample = () => {
  const data = JSON.parse(JSON.stringify(DEMO_CASES.pigs.data));
  require("../modules/case-documents").migrate(data);
  return data;
};

test("an empty case lists every section to complete, with nothing made up", () => {
  const r = PO.readiness({});
  assert.deepEqual(r.ready, ["Deposition testimony"]);
  assert.ok(r.missing.some(m => m.section === "Claims" && /counts/.test(m.what)));
  const h = PO.bodyHtml({});
  assert.match(h, /\[To complete: the claims, from the complaint\]/);
  assert.match(h, /No deposition testimony will be offered/);
});

test("claims, defenses, stipulations, contested issues and witnesses come from the case", () => {
  const data = sample();
  data.counts[0].answer = "Denied. Affirmative defenses: Failure to mitigate; Consent.";
  const { element, card: el } = B.addElement(data, data.counts[0].id, "They destroyed the house");
  B.addElement(data, data.counts[0].id, "Damages from the entry");
  const denied = B.addCard(data, "event", B.uidOf(data.timeline[2], "ev"));
  B.connect(data, denied.id, el.id, "proves");
  ST.add(data, { text: "The house stood on the plaintiff's land.", source: "signed", signed: true });
  ST.add(data, { text: "The wolf visited twice.", source: "correspondence" });
  data.people = [{ id: "p1", name: "Ann Witness", role: "Witness" }, { id: "p2", name: "Dr. Expert", role: "Expert" }];

  assert.deepEqual(PO.defenses(data), ["Failure to mitigate", "Consent"]);
  const iss = PO.issues(data);
  assert.deepEqual(iss.map(i => i.text), ["Whether they destroyed the house", "Whether this is proved: damages from the entry"]);
  assert.equal(iss[0].status, "disputed");
  assert.equal(PO.estimateDays(data), 1.5);
  const h = PO.bodyHtml(data);
  assert.match(h, /II\. DEFENSES/);
  assert.match(h, /<li>Consent<\/li>/);
  assert.match(h, /The wolf visited twice\. \(proposed\)/);
  assert.doesNotMatch(h, /plaintiff's land\. \(proposed\)/);
  assert.match(h, /Ann Witness/);
  assert.match(h, /about 1\.5 days/);
});

test("the pretrial date comes from the calendar when one is set", () => {
  const cd = { clerkCalendarEvents: [
    { title: "Pretrial conference", date: "2026-01-05", type: "Conference" },
    { title: "Proposed pretrial order due", date: "2026-08-01", type: "Deadline" },
    { title: "Pre-trial conference", date: "2026-08-15", type: "Conference" }
  ] };
  assert.deepEqual(PO.deadline(cd, "2026-06-01"), { date: "2026-08-01", title: "Proposed pretrial order due" });
  assert.equal(PO.deadline(cd, "2026-09-01"), null);
});
