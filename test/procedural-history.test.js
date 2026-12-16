const test = require("node:test");
const assert = require("node:assert");
const P = require("../modules/procedural-history");

const base = () => ({
  partyRole: "PLAINTIFF",
  caseInfo: { plaintiff: "Jane Doe", defendant: "John Roe" },
  docketWatch: { entries: [
    { key: "a", number: "1", date: "2025-03-03", text: "COMPLAINT against John Roe filed by Jane Doe." },
    { key: "b", number: "14", date: "2025-06-10", text: "MOTION to Compel Discovery filed by Jane Doe" }
  ] },
  filings: [{ title: "Motion to Compel Discovery", filedAt: "2025-06-10", envelope: "9988" }],
  clerkCalendarEvents: [
    { title: "Hearing on motion to compel", date: "2025-07-01", type: "Hearing", sourceDocName: "Notice of Hearing", sourcePage: 1 },
    { title: "Status conference", date: "2025-08-01", type: "Conference" },
    { title: "Response due", date: "2025-07-10", type: "Deadline", sourceDocName: "Order" },
    { title: "Trial", date: "2099-01-01", type: "Trial", sourceDocName: "Scheduling Order" }
  ],
  service: [
    { kind: "complaint", party: "John Roe", direction: "by-us", method: "personal", on: "2025-03-10", proof: "u1" },
    { paper: "First Interrogatories", kind: "interrogatories", direction: "on-us", method: "mail", on: "2025-04-01" }
  ]
});
const opts = { today: "2025-12-01", labelOf: () => "Exhibit 4" };

test("steps come in date order, past only, with no deadlines", () => {
  const s = P.steps(base(), opts);
  assert.deepStrictEqual(s.map(x => x.date), ["2025-03-03", "2025-03-10", "2025-04-01", "2025-06-10", "2025-07-01", "2025-08-01"]);
  assert.ok(!s.some(x => /Response due|Trial/.test(x.text)));
});

test("the same filing from the docket and e-filing is kept once with both citations", () => {
  const s = P.steps(base(), opts).filter(x => x.date === "2025-06-10");
  assert.strictEqual(s.length, 1);
  assert.strictEqual(s[0].cite, "Doc. 14; Filed June 10, 2025, Envelope 9988");
});

test("a step with nothing filed behind it is marked, never cited", () => {
  const t = P.text(base(), opts);
  assert.match(t, /On August 1, 2025, the court held the status conference\. \[add the filing this comes from\]/);
  assert.match(t, /On April 1, 2025, Jane Doe was served with the First Interrogatories by first-class U\.S\. mail, postage prepaid\. \[attach the return of service\]/);
  assert.match(t, /John Roe was served with the complaint and summons by handing a copy to the person\. \(Return of service, Exhibit 4\.\)/);
  assert.match(t, /On March 3, 2025: Complaint against John Roe filed by Jane Doe\. \(Doc\. 1\.\)/);
  const cited = P.text(base(), { ...opts, includeMissing: false });
  assert.ok(!cited.includes("[add the filing") && !cited.includes("[attach"));
  assert.ok(cited.includes("Doc. 14"));
});

test("a docket entry's clerk event isn't repeated", () => {
  const c = base();
  c.clerkCalendarEvents.push({ title: "Complaint", date: "2025-03-03", type: "Filing Date", docketKey: "a" });
  assert.strictEqual(P.steps(c, opts).filter(x => x.date === "2025-03-03").length, 1);
});

test("an empty case has no history and html is empty", () => {
  assert.deepStrictEqual(P.steps({}, opts), []);
  assert.strictEqual(P.text({}, opts), "");
  assert.strictEqual(P.html({}, opts), "");
  const h = P.html(base(), opts);
  assert.match(h, /PROCEDURAL HISTORY/);
  assert.match(h, /<span style="background: #fff3bf;">\[add the filing this comes from\]<\/span>/);
});
