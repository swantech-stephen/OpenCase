const test = require("node:test");
const assert = require("node:assert");
const CaseImport = require("../modules/case-import");
const People = require("../modules/people");

const PACER = `<table><tr><th>Date Filed</th><th>#</th><th>Docket Text</th></tr>
<tr><td width="94" nowrap>01/05/2099</td><td><a href="/doc1/1">1</a>&nbsp;(12 pgs)</td><td>COMPLAINT against Acme Corp. Filing fee $ 405.</td></tr>
<tr><td>02/10/2099</td><td><a href="x">7</a></td><td>MOTION to Dismiss by Acme Corp.</td></tr>
<tr><td>03/01/2099</td><td>9</td><td>ORDER granting in part 7 Motion to Dismiss. Signed by Judge Lee.</td></tr></table>`;

test("reads a PACER docket report", () => {
  const e = CaseImport.parseDocket(PACER);
  assert.deepStrictEqual(e.map(x => [x.date, x.number]), [["2099-01-05", "1"], ["2099-02-10", "7"], ["2099-03-01", "9"]]);
  assert.match(e[0].text, /^COMPLAINT against Acme/);
});

test("reads docket text pasted line by line, joining wrapped lines", () => {
  const e = CaseImport.parseDocket("Date Filed  #  Docket Text\n01/05/2099  1  COMPLAINT against Acme\n   Corp. (Attachments: # 1 Exhibit)\n2099-02-01 ANSWER by Acme");
  assert.strictEqual(e.length, 2);
  assert.match(e[0].text, /Acme Corp\. \(Attachments/);
  assert.strictEqual(e[1].number, "");
});

test("detects CSV kinds", () => {
  const k = t => CaseImport.detectCsv(CaseImport.parseCsv(t));
  assert.strictEqual(k("Date Filed,#,Docket Text\n1/5/2099,1,Complaint"), "docket");
  assert.strictEqual(k("First Name,Last Name,Email,Type\nAnn,Lee,a@x.com,Witness"), "people");
  assert.strictEqual(k("Date,Description\n2099-01-01,Met"), "events");
  assert.strictEqual(k("File Name,Date,Description\nlease.pdf,2099-01-01,Lease"), "documents");
  assert.strictEqual(k("foo,bar\n1,2"), "");
  assert.strictEqual(k("Name\tPhone\nAnn\t555"), "people");
});

test("dates in the usual formats", () => {
  assert.strictEqual(CaseImport.isoDate("1/5/2099"), "2099-01-05");
  assert.strictEqual(CaseImport.isoDate("Jan 5, 2099"), "2099-01-05");
  assert.strictEqual(CaseImport.isoDate("5 January 2099"), "2099-01-05");
  assert.strictEqual(CaseImport.isoDate("2099-02-30"), "");
  assert.strictEqual(CaseImport.isoDate("soon"), "");
});

test("contacts: names, roles, contact details; existing people are duplicates", () => {
  const c = { people: [{ id: "p1", name: "Ann Lee", role: "Witness", aliases: [] }] };
  const r = CaseImport.readFile(c, { name: "contacts.csv", text: "First Name,Last Name,Email,Phone,Contact Type\nAnn,Lee,a@x.com,,Witness\nBob,Ray,,555-1212,Opposing Counsel\n" }, { roles: People.ROLES });
  assert.strictEqual(r.kind, "people");
  assert.deepStrictEqual(r.items.map(p => [p.name, p.role, p.duplicate]), [["Ann Lee", "Witness", true], ["Bob Ray", "Counsel", false]]);
  r.items[0].keep = false;
  const out = CaseImport.apply(c, "people", r.items, { people: People });
  assert.deepStrictEqual(out, { added: 1, skipped: 0 });
  assert.strictEqual(c.people[1].contact, "555-1212");
});

test("docket import adds reviewed entries and calendar events once", () => {
  const c = {};
  const r = CaseImport.readFile(c, { name: "docket.html", text: PACER });
  assert.strictEqual(r.kind, "docket");
  assert.deepStrictEqual(CaseImport.apply(c, "docket", r.items), { added: 3, skipped: 0 });
  assert.ok(c.docketWatch.entries.every(e => e.reviewed && e.imported));
  assert.deepStrictEqual(c.clerkCalendarEvents.map(e => e.type), ["Filing Date", "Filing Date", "Order"]);
  const again = CaseImport.readFile(c, { name: "docket.html", text: PACER });
  assert.ok(again.items.every(e => e.duplicate));
  assert.deepStrictEqual(CaseImport.apply(c, "docket", again.items), { added: 0, skipped: 3 });
});

test("events and a document index go to the chronology without repeats", () => {
  const c = { timeline: [{ date: "2099-01-01", event: "Met at the site" }] };
  const r = CaseImport.readFile(c, { name: "events.csv", text: 'Date,Subject,Details\n1/1/2099,"Met at the site",\n1/2/2099,Called Bob,"About the, lease"\n' });
  assert.deepStrictEqual(r.items.map(e => e.duplicate), [true, false]);
  assert.strictEqual(r.items[1].event, "Called Bob — About the, lease");
  assert.deepStrictEqual(CaseImport.apply(c, "events", r.items.filter(i => !i.duplicate), { side: "ours" }), { added: 1, skipped: 0 });
  assert.strictEqual(c.timeline[1].servedBy, "ours");
  const d = CaseImport.readFile(c, { name: "docs.csv", text: "File Name,Date,Description\nlease.pdf,2099-01-03,Signed lease\n" });
  assert.strictEqual(d.kind, "documents");
  assert.strictEqual(d.items[0].event, "Document: lease.pdf — Signed lease");
});

test("folder tags come from sub-folders; system files are skipped", () => {
  assert.deepStrictEqual(CaseImport.folderTags("Case/Medical/2024_bills/x.pdf"), ["Medical", "2024 bills"]);
  assert.deepStrictEqual(CaseImport.folderTags("Case/x.pdf"), []);
  assert.ok(CaseImport.skipFile("Case/.DS_Store"));
  assert.ok(CaseImport.skipFile("Case/__MACOSX/a.pdf"));
  assert.ok(!CaseImport.skipFile("Case/Medical/a.pdf"));
});

test("an unreadable file says what it can read", () => {
  const r = CaseImport.readFile({}, { name: "x.csv", text: "foo,bar\n1,2" });
  assert.strictEqual(r.kind, "");
  assert.match(r.error, /saved docket page/);
});
