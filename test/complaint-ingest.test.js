const test = require("node:test");
const assert = require("node:assert");
const CI = require("../modules/complaint-ingest");
const CaseDocs = require("../modules/case-documents");

const PAGES = [
  { page: 1, text: `IN THE STATE COURT OF FULTON COUNTY
JANE ROE, Plaintiff, v. ACME ROOFING, LLC, Defendant.
COMPLAINT
PARTIES
1. Plaintiff Jane Roe is a resident of Fulton County, Georgia.
2. Defendant Acme Roofing, LLC is a Georgia limited liability company.
FACTS
3. On March 8, 2026, Plaintiff and Defendant signed a contract to replace the roof of Plaintiff's home.
4. On March 9, 2026, Plaintiff paid Defendant a deposit of $5,000.` },
  { page: 2, text: `Page 2 of 3
5. On April 2, 2026, rain came through the new roof and damaged the kitchen ceiling.
COUNT I - BREACH OF CONTRACT
6. Plaintiff restates paragraphs 1 through 5.
7. Defendant breached the contract by installing the roof without flashing.
COUNT II - NEGLIGENCE
8. Defendant owed Plaintiff a duty to install the roof with reasonable care.` }
];

test("paragraphs are numbered in order with their pages and sections", () => {
  const paras = CI.paragraphs(PAGES);
  assert.deepStrictEqual(paras.map(p => p.number), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.strictEqual(paras[4].page, 2);
  assert.strictEqual(paras[2].section, "facts");
  assert.strictEqual(paras[6].section, "count");
  assert.ok(!/Page 2 of 3/.test(paras[3].text));
});

test("read gives the facts with their dates and the counts with their paragraphs", () => {
  const r = CI.read(CI.paragraphs(PAGES));
  assert.deepStrictEqual(r.facts.map(f => [f.paragraph, f.date]), [[3, "2026-03-08"], [4, "2026-03-09"], [5, "2026-04-02"]]);
  assert.match(r.facts[0].text, /^On March 8, 2026, Plaintiff and Defendant signed a contract to replace the roof of Plaintiff's home\.$/);
  assert.deepStrictEqual(r.counts.map(c => [c.title, c.from, c.to]), [["Breach of Contract", 6, 7], ["Negligence", 8, 8]]);
});

test("proposals link a fact the case already has and add the rest; applying marks paragraph and source", () => {
  const caseData = {
    timeline: [{ date: "", event: "On April 2, 2026, rain came through the new roof and damaged the kitchen ceiling.", status: "Pending", servedBy: "PLAINTIFF" }],
    counts: [{ id: "c1", title: "Negligence", description: "", answer: "" }]
  };
  const list = CI.proposals(caseData, CI.read(CI.paragraphs(PAGES)));
  const byId = Object.fromEntries(list.map(p => [p.id, p]));
  assert.strictEqual(byId["fact-5"].action, "link");
  assert.strictEqual(byId["fact-3"].action, "add");
  assert.strictEqual(list.filter(p => p.kind === "count").length, 1, "Negligence already exists");
  const out = CI.applyProposals(caseData, list, list.map(p => p.id), { newCountId: () => "c2" });
  assert.deepStrictEqual(out, { added: 2, linked: 1, counts: 1 });
  assert.strictEqual(caseData.timeline[0].complaintParagraph, 5);
  assert.strictEqual(caseData.timeline[0].requestSource, "Complaint, Pg 2");
  assert.strictEqual(caseData.timeline[0].date, "2026-04-02");
  const added = caseData.timeline.find(t => t.complaintParagraph === 3);
  assert.strictEqual(added.servedBy, "PLAINTIFF");
  assert.strictEqual(added.requestSource, "Complaint, Pg 1");
  assert.deepStrictEqual(caseData.counts[1].complaintParagraphs, [6, 7]);
  // Ingesting again proposes nothing new for the linked facts
  assert.ok(!CI.proposals(caseData, CI.read(CI.paragraphs(PAGES))).some(p => p.kind === "fact"));
});

test("paragraphFor uses the item's own paragraph, else a clear wording match", () => {
  const paras = CI.paragraphs(PAGES);
  assert.strictEqual(CI.paragraphFor({ event: "anything", complaintParagraph: 7 }, paras), 7);
  assert.strictEqual(CI.paragraphFor({ event: "Plaintiff paid Defendant a deposit of $5,000 on March 9, 2026." }, paras), 4);
  assert.strictEqual(CI.paragraphFor({ event: "The weather was nice." }, paras), null);
});

test("normalizeSplit keeps only text that is in the complaint", () => {
  const pages = [{ page: 1, text: "The defendant hit the plaintiff's parked car on May 1, 2026, in a store parking lot. The plaintiff was injured." }];
  const out = CI.normalizeSplit({ paragraphs: [
    { number: 1, text: "The defendant hit the plaintiff's parked car on May 1, 2026, in a store parking lot.", section: "facts", count: "" },
    { number: 2, text: "The defendant was drunk and speeding through the lot.", section: "facts", count: "" }
  ] }, pages);
  assert.strictEqual(out.length, 1);
  assert.strictEqual(out[0].number, 1);
});

test("CaseDocs: a complaint is a single document, labelled Complaint", () => {
  const data = CaseDocs.migrate({ exhibits: [], timeline: [] });
  const a = CaseDocs.add(data, { pages: [{ text: "one" }] }, "complaint");
  CaseDocs.add(data, { pages: [{ text: "two" }] }, "complaint");
  assert.strictEqual(CaseDocs.ofKind(data, "complaint").length, 1);
  assert.strictEqual(CaseDocs.complaint(data).pages.length, 2);
  CaseDocs.reindex(data);
  assert.strictEqual(CaseDocs.complaint(data).id, "Complaint");
  assert.strictEqual(CaseDocs.complaint(data).pages[1].pageLabel, "Complaint, Pg 2");
  assert.ok(a);
});

test("normalizeSplit reads a paragraph number written as '¶ 7' or '7.'", () => {
  const pages = [{ page: 1, text: "7. On March 3, 2025, Defendant inspected the roof at 12 Elm Street.\n8. Defendant never returned to repair the leak." }];
  const out = CI.normalizeSplit({ paragraphs: [
    { number: "¶ 7", text: "On March 3, 2025, Defendant inspected the roof at 12 Elm Street.", section: "facts" },
    { number: "8.", text: "Defendant never returned to repair the leak.", section: "facts" }
  ] }, pages);
  assert.deepEqual(out.map(p => p.number), [7, 8]);
});

test("normalizeSplit reads a section written as 'Facts' or 'COUNT'", () => {
  const pages = [{ page: 1, text: "7. On March 3, 2025, Defendant inspected the roof at 12 Elm Street.\n8. Defendant never returned to repair the leak." }];
  const out = CI.normalizeSplit({ paragraphs: [
    { number: 7, text: "On March 3, 2025, Defendant inspected the roof at 12 Elm Street.", section: "Facts" },
    { number: 8, text: "Defendant never returned to repair the leak.", section: "COUNT", count: "Count I" }
  ] }, pages);
  assert.deepEqual(out.map(p => p.section), ["facts", "count"]);
});
