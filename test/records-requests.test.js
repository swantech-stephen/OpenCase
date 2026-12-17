const test = require("node:test");
const assert = require("node:assert");
const R = require("../modules/records-requests");
const Rules = require("../modules/deadline-rules");
const Custody = require("../modules/custody");

test("suggestions come from the chronology, with dates and report numbers, and drop once requested", () => {
  const c = { timeline: [
    { date: "2025-03-02", event: "Officer Diaz wrote incident report no. 25-1234 at the scene." },
    { date: "2025-03-09", event: "The police came back and spoke to the neighbor." },
    { date: "2025-03-05", event: "I called 911 when the dog got loose." },
    { date: "2025-03-06", event: "We had dinner." }
  ] };
  const s = R.suggestions(c);
  const police = s.find(x => x.agency === "Police department");
  assert.deepStrictEqual([police.dateFrom, police.dateTo, police.reportNumbers], ["2025-03-02", "2025-03-09", "25-1234"]);
  assert.deepStrictEqual(police.from, ["Chronology 1", "Chronology 2"]);
  assert.ok(s.some(x => x.agency.startsWith("911")));
  R.add(c, { agency: "Police department", records: police.records });
  assert.ok(!R.suggestions(c).some(x => x.agency === "Police department"));
});

test("FOIA: reply due in 20 business days, and an appeal window after a denial", () => {
  const c = {};
  const { request: r } = R.add(c, { law: "US", agency: "FBI", records: "1. Records about me\n2. Visitor logs", sentOn: "2025-04-01" });
  assert.deepStrictEqual(r.records, ["Records about me", "Visitor logs"]);
  assert.strictEqual(R.responseDue(r).due, "2025-04-29");
  assert.strictEqual(R.status(r, "2025-05-01").state, "overdue");
  let d = Rules.list(c, { now: "2025-04-10" }).find(e => e.kind === "records");
  assert.strictEqual(d.title, "FBI's reply to records request PR1");
  R.edit(c, "PR1", { outcome: "denied", replyOn: "2025-04-20" });
  assert.strictEqual(R.appealDue(R.find(c, "PR1")).due, "2025-07-21");
  d = Rules.list(c, { now: "2025-04-21" }).filter(e => e.kind === "records");
  assert.deepStrictEqual(d.map(e => e.title), ["Appeal of records request PR1 (denied)"]);
  R.edit(c, "PR1", { appealSentOn: "2025-05-01" });
  assert.strictEqual(Rules.list(c, { now: "2025-05-02" }).filter(e => e.kind === "records").length, 0);
});

test("state laws: Georgia's 3 business days; Florida says promptly with no date", () => {
  const c = {};
  const ga = R.add(c, { law: "GA", agency: "Atlanta Police Department", records: ["Body camera video"], sentOn: "2025-04-04" }).request;
  assert.strictEqual(R.responseDue(ga).due, "2025-04-09");
  const fl = R.add(c, { law: "FL", agency: "Miami-Dade PD", records: ["Report"], sentOn: "2025-04-04" }).request;
  assert.strictEqual(R.responseDue(fl).due, "");
  assert.match(R.responseDue(fl).text, /prompt/);
  assert.strictEqual(R.appealDue({ ...ga, outcome: "denied", replyOn: "2025-04-10" }).due, "");
});

test("the letter describes the records from the case and asks for a fee waiver where the law has one", () => {
  const c = {};
  const r = R.add(c, { law: "US", agency: "U.S. Postal Service", contact: "FOIA Office\n475 L'Enfant Plaza", records: ["Delivery scans for the package"], dateFrom: "2025-03-02", dateTo: "2025-03-09", places: "12 Oak St", reportNumbers: "9400 1234", feeWaiver: true }).request;
  const html = R.letterHtml(c, r, { requester: "Ann Lee", today: "2025-04-01" });
  assert.match(html, /Freedom of Information Act \(5 U\.S\.C\. § 552\)/);
  assert.match(html, /<li>Delivery scans for the package<\/li>/);
  assert.match(html, /Dates: from March 2, 2025 through March 9, 2025\. Location: 12 Oak St\. Report or case numbers: 9400 1234\./);
  assert.match(html, /waiver of fees under 5 U\.S\.C\. § 552\(a\)\(4\)\(A\)\(iii\)/);
  assert.match(html, /20 business days/);
  assert.match(R.appealHtml(c, { ...r, outcome: "denied", replyOn: "2025-04-20" }, { today: "2025-04-25" }), /I appeal the denial dated April 20, 2025 under 5 U\.S\.C/);
});

test("records received show the request in their chain of custody", () => {
  const ex = { pages: [{ original: { id: "o1", name: "report.pdf", uploadedAt: "2025-05-01T10:00:00Z", sha256: "a".repeat(64), size: 10 } }],
    recordsRequest: { id: "PR1", agency: "Atlanta Police Department", sentOn: "2025-04-04", law: "O.C.G.A. § 50-18-70 et seq.", at: "2025-05-01T10:00:01Z" } };
  const ev = Custody.events({}, ex).find(e => /records request/.test(e.what));
  assert.strictEqual(ev.detail, "Atlanta Police Department · request PR1 · sent 2025-04-04 · under O.C.G.A. § 50-18-70 et seq.");
});

test("needs an agency and the records", () => {
  assert.match(R.add({}, { records: ["x"] }).error, /agency/);
  assert.match(R.add({}, { agency: "x" }).error, /records/);
});

test("a typed date reads as the same day in any time zone", () => {
  const { execFileSync } = require("node:child_process");
  const code = 'const R=require("./modules/records-requests");const c={};const r=R.add(c,{agency:"City police",records:"Body camera video",sentOn:"Oct 12, 2025"});process.stdout.write(String(r.request.sentOn))';
  const run = tz => execFileSync(process.execPath, ["-e", code], { env: { ...process.env, TZ: tz }, cwd: require("node:path").join(__dirname, "..") }).toString();
  assert.strictEqual(run("Asia/Tokyo"), "2025-10-12");
  assert.strictEqual(run("America/Los_Angeles"), "2025-10-12");
});
