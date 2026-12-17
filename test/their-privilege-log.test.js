const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../modules/their-privilege-log");

const TSV = [
  "Log No.\tDate\tAuthor\tRecipients\tDoc Type\tDescription\tPrivilege Asserted",
  "PRIV-001\t03/04/2024\tJ. Hale, Esq.\tR. Mason\tEmail\tEmail providing legal advice regarding lease termination notice\tAttorney-Client",
  "PRIV-002\t1/15/2023\tR. Mason\tJ. Hale, Esq.; Tom Whitfield (adjuster)\tEmail\tEmail seeking legal advice\tAttorney-Client",
  "PRIV-003\t2024-05-01\t\t\tSpreadsheet\tMonthly rent ledger for unit 14\tWork Product",
  "PRIV-004\tMay 9, 2024\tJ. Hale, Esq.\tR. Mason\tMemo\tMemo analyzing claims in anticipation of litigation over unit 14\tWork Product"
].join("\n");

test("a tab-separated log is read by its header row", () => {
  const r = L.parseTable(TSV);
  assert.equal(r.header, true);
  assert.equal(r.entries.length, 4);
  assert.deepEqual(r.entries[0], { n: "PRIV-001", date: "03/04/2024", author: "J. Hale, Esq.", recipients: "R. Mason", type: "Email",
    description: "Email providing legal advice regarding lease termination notice", privilege: "Attorney-Client", resolved: false });
});

test("CSV with quotes, pipe tables and wide-space text from a PDF all read", () => {
  const csv = 'No.,Date,From,To,Description,Privilege\n1,2024-01-02,"Hale, J.",Mason,"Letter re: notice, and cure",Attorney-Client';
  assert.equal(L.parseTable(csv).entries[0].description, "Letter re: notice, and cure");
  assert.equal(L.parseTable(csv).entries[0].author, "Hale, J.");
  const pipe = "| # | Date | Author | Recipients | Description | Privilege |\n|---|---|---|---|---|---|\n| 7 | 2024-02-02 | Hale | Mason | Email re strategy | AC |";
  assert.equal(L.parseTable(pipe).entries[0].n, "7");
  const pdf = "DEFENDANT'S PRIVILEGE LOG\nEntry    Date        Author     Recipients    Description                         Privilege\n1        2024-02-02  Hale       Mason         Email concerning the inspection     Attorney-Client\n                                              report and repair estimate\n2        2024-02-03  Mason      Hale          Reply                               Attorney-Client";
  const r = L.parseTable(pdf);
  assert.equal(r.entries.length, 2);
  assert.equal(r.entries[0].description, "Email concerning the inspection report and repair estimate");
  assert.deepEqual(L.parseTable("just some words\nno table here").entries, []);
});

test("dates in common forms", () => {
  assert.equal(L.isoDate("03/04/2024"), "2024-03-04");
  assert.equal(L.isoDate("May 9, 2024"), "2024-05-09");
  assert.equal(L.isoDate("Sept. 1, 2023"), "2023-09-01");
  assert.equal(L.isoDate("2024-5-1"), "2024-05-01");
  assert.equal(L.isoDate("unknown"), "");
});

test("each entry is flagged for what's missing or doubtful", () => {
  const data = { people: [{ id: "p1", name: "Tom Whitfield", role: "Witness" }] };
  L.save(data, L.parseTable(TSV).entries, { source: "Defendant's privilege log" });
  data.theirPrivilegeLog.counselFrom = "2023-06-01";
  const r = L.review(data);
  const ids = i => r[i].flags.map(f => f.id);
  assert.deepEqual(ids(0), []);
  assert.deepEqual(ids(1), ["thirdParty", "boilerplate", "beforeCounsel"]);
  assert.match(r[1].flags[0].text, /\(Tom Whitfield\)/);
  assert.deepEqual(ids(2), ["noAuthor", "businessWorkProduct"]);
  assert.deepEqual(ids(3), [], "work product about litigation isn't flagged as a business record");
  // A third party found by the word, with nobody under People
  assert.deepEqual(L.flagsOf({ n: "1", date: "2024-01-01", author: "Hale", recipients: "Mason; the insurance adjuster", type: "Email", description: "Email about the repair estimate dispute", privilege: "Attorney-Client" }).map(f => f.id), ["thirdParty"]);
  assert.deepEqual(L.flagsOf({ n: "2", date: "", author: "", recipients: "", type: "Letter", description: "", privilege: "" }).map(f => f.id), ["noAuthor", "noRecipients", "noPrivilege", "noDescription", "noDate"]);
  // Resolved entries leave the flagged list
  data.theirPrivilegeLog.entries[1].resolved = true;
  assert.deepEqual(L.flagged(data).map(e => e.n), ["PRIV-003"]);
});

test("the model's rows are kept only when their description is in the log", () => {
  const chunk = "1 | 2024-01-01 | Hale | Mason | Email regarding notice | AC";
  const kept = L.normalize({ entries: [
    { n: "1", date: "2024-01-01", author: "Hale", recipients: "Mason", type: "Email", description: "Email regarding notice", privilege: "AC" },
    { n: "2", date: "", author: "Ghost", recipients: "", type: "", description: "A row that isn't there", privilege: "AC" }
  ] }, chunk);
  assert.deepEqual(kept.map(e => e.n), ["1"]);
  assert.deepEqual(L.normalize(null, chunk), []);
  const parts = L.chunks(Array.from({ length: 400 }, (_, i) => `row ${i} ${"x".repeat(40)}`).join("\n"), 6000);
  assert.ok(parts.length >= 3 && parts.every(p => p.length <= 6000));
  assert.equal(L.buildMessages("abc")[1].content.includes("abc"), true);
});

test("the letter lists flagged entries by number, escaped, and the reply is tracked", () => {
  const data = {};
  L.save(data, [{ n: "PRIV-9", date: "2024-01-01", author: "", recipients: "", type: "Memo", description: "Notes <draft>", privilege: "Work Product" }]);
  const html = L.letterHtml(data, { law: "GA", respondBy: "January 20, 2027" });
  assert.match(html, /O\.C\.G\.A\. § 9-11-26\(b\)\(5\)/);
  assert.match(html, /Entry PRIV-9/);
  assert.match(html, /Notes &lt;draft&gt;/);
  assert.match(html, /by January 20, 2027/);
  assert.match(L.letterHtml(data), /Fed\. R\. Civ\. P\. 26\(b\)\(5\)\(A\)[\s\S]*within 14 days/);
  assert.equal(L.letterStatus(data).state, "none");
  const letter = L.recordLetter(data, { sentAt: "2027-01-06", dueAt: "2027-01-20", with: "J. Hale" });
  assert.equal(data.correspondence[0].topic, "Privilege log deficiencies");
  assert.equal(data.correspondence[0].followUp, "2027-01-20");
  assert.equal(letter.correspondenceId, data.correspondence[0].id);
  assert.equal(L.letterStatus(data, { today: "2027-01-10" }).state, "waiting");
  assert.equal(L.letterStatus(data, { today: "2027-01-21" }).state, "overdue");
});
