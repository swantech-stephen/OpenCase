const test = require("node:test");
const assert = require("node:assert");
const WrittenDepo = require("../modules/written-depo");
const Depositions = require("../modules/depositions");

const base = () => ({ caseInfo: { jurisdiction: "US" }, documents: [{ id: "Exhibit 1", name: "Invoice", tags: ["Exhibit"], pages: [{ rawText: "Invoice" }] }],
  timeline: [{ date: "2026-02-03", event: "Dana Reyes inspected the roof and found no damage." }, { date: "2026-02-04", event: "Someone else called." }] });

test("direct questions: custodian foundation, the witness's facts and exhibits", () => {
  const c = base();
  const out = WrittenDepo.add(c, { deponent: "Records Custodian", custodian: true, organization: "Acme Bank", records: "account statements for 2025" });
  WrittenDepo.draftDirect(c, out.written.id, { exhibits: ["Exhibit 1"] });
  const qs = WrittenDepo.find(c, "WD1").direct;
  assert.match(qs[1], /custodian of records for Acme Bank/);
  assert.ok(qs.some(q => /regularly conducted business activity/.test(q)));
  assert.ok(qs.some(q => /marked Exhibit 1 \(Invoice\)/.test(q)));
  WrittenDepo.add(c, { deponent: "Dana Reyes" });
  WrittenDepo.draftDirect(c, "WD2");
  const f = WrittenDepo.find(c, "WD2").direct;
  assert.strictEqual(f.length, 2);
  assert.match(f[1], /^On or about February 3, 2026, Dana Reyes inspected/);
});

test("the schedule and deadlines by court", () => {
  const c = base();
  WrittenDepo.add(c, { deponent: "Dana Reyes", servedOn: "2026-05-01" });
  const w = WrittenDepo.find(c, "WD1");
  assert.deepStrictEqual(WrittenDepo.schedule(w, { law: "US" }), { cross: "2026-05-15", redirect: "", recross: "" });
  assert.strictEqual(WrittenDepo.schedule(w, { law: "GA" }).cross, "2026-05-31");
  let e = WrittenDepo.deadlineEntries(c, { law: "US", today: "2026-05-02" });
  assert.deepStrictEqual(e.map(x => [x.title, x.due]), [["Cross questions for Dana Reyes", "2026-05-15"]]);
  WrittenDepo.edit(c, "WD1", { crossOn: "2026-05-10" });
  e = WrittenDepo.deadlineEntries(c, { law: "US", today: "2026-05-11" });
  assert.deepStrictEqual(e.map(x => [x.title, x.due]), [["Redirect questions for Dana Reyes", "2026-05-17"]]);
  assert.match(WrittenDepo.noticeHtml(c, "WD1", { law: "US" }), /within 14 days.*by May 15, 2026/);
});

test("answers become a transcript Depositions can cite", () => {
  const c = base();
  WrittenDepo.add(c, { deponent: "Dana Reyes", direct: "1. State your name.\n2. Did you inspect the roof on February 3, 2026, and what did you find when you looked at the shingles and the flashing?", cross: ["Were you paid for the inspection?"] });
  assert.ok(WrittenDepo.addTranscript(c, "WD1").error);
  WrittenDepo.edit(c, "WD1", { answers: ["Dana Reyes.", "Yes. I found no damage to the shingles or the flashing.", "No."], answeredOn: "2026-06-01" });
  const { exhibit } = WrittenDepo.addTranscript(c, "WD1");
  assert.strictEqual(exhibit.deposition.witness, "Dana Reyes");
  const lines = Depositions.lines(exhibit);
  assert.ok(lines.length > 6);
  assert.strictEqual(lines[0].page, 1);
  assert.ok(lines.some(l => /A\. Yes\. I found no damage/.test(l.text)));
  assert.ok(lines.some(l => /CROSS QUESTIONS/.test(l.text)));
  assert.strictEqual(Depositions.transcripts(c).length, 1);
  // Adding again replaces the pages, not a second transcript
  WrittenDepo.addTranscript(c, "WD1");
  assert.strictEqual(Depositions.transcripts(c).length, 1);
});
