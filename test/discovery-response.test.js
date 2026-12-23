// Run with: npm test
// Our responses to what the other side served: which items are selected, how each kind of document body is
// built, the deadlines, and the counts the answer pleading uses.
const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("../modules/discovery-response");
const P = require("../modules/party-side");
const { DEMO_CASES } = require("../modules/demo-cases");

const clone = (value) => JSON.parse(JSON.stringify(value));
const text = (html) => html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();

/** A document context shaped like getDocumentContext(), for a defendant answering the plaintiff */
function makeCtx(overrides = {}) {
  return {
    info: {},
    plaintiff: "Penelope Porcino",
    defendant: "Ulric Wolfe",
    activeRole: "Defendant",
    opposingRole: "Plaintiff",
    activeParty: "Ulric Wolfe",
    opposingParty: "Penelope Porcino",
    ...overrides
  };
}

function sampleCase(role = "DEFENDANT") {
  return {
    partyRole: role,
    caseInfo: {},
    interrogatories: [
      { id: "i1", text: "State where you were on April 6.", servedBy: "DEFENDANT", status: "Pending", response: "" },
      { id: "i2", text: "Identify each person who built the house.", servedBy: "PLAINTIFF", status: "Pending", response: "", servedOn: "2026-10-14" },
      { id: "i3", text: "State what you did after the house fell.", servedBy: "PLAINTIFF", status: "Answered", response: "I called the sheriff.", servedOn: "2026-10-14" },
      { id: "i4", text: "Describe every inspection.", servedBy: "PLAINTIFF", status: "Objection", response: "Overbroad and unduly burdensome." }
    ],
    documentRequests: [
      { id: "r1", text: "All photographs of Lot 1.", servedBy: "DEFENDANT", status: "Pending", response: "" },
      { id: "r2", text: "All receipts for the straw.", servedBy: "PLAINTIFF", status: "Produced", response: "See #[Exhibit 2, Pg 1]." },
      { id: "r3", text: "All messages about the family.", servedBy: "PLAINTIFF", status: "Produced", response: "" },
      { id: "r4", text: "All weather records.", servedBy: "PLAINTIFF", status: "Pending", response: "" }
    ],
    timeline: [
      { servedBy: "DEFENDANT", date: "Apr 6, 2026", event: "Defendant knocked at the door.", status: "Pending", response: "" },
      { servedBy: "PLAINTIFF", date: "Apr 5, 2026", event: "The straw house had no permit.", status: "Denied", response: "No permit is required." },
      { servedBy: "PLAINTIFF", date: "", event: "", status: "Pending", response: "" },
      { servedBy: "PLAINTIFF", date: "Apr 6, 2026", event: "Penelope was inside. #[Exhibit 1, Pg 1]", status: "Pending", response: "" },
      { servedBy: "PLAINTIFF", date: "Apr 7, 2026", event: "Defendant blew the house down.", status: "Admitted", response: "" },
      { servedBy: "PLAINTIFF", date: "Apr 8, 2026", event: "The house was insured.", status: "Objection", response: "" }
    ],
    counts: []
  };
}

// --- Item selection by side ---------------------------------------------------------------------

test("only the other side's items are selected, numbered among their items", () => {
  const data = sampleCase("DEFENDANT");
  const rogs = R.entries(data, "interrogatories");
  assert.deepEqual(rogs.map(e => [e.number, e.id]), [[1, "i2"], [2, "i3"], [3, "i4"]]);
  assert.deepEqual(rogs.map(e => e.index), [1, 2, 3]);
  assert.deepEqual(R.entries(data, "documentRequests").map(e => e.id), ["r2", "r3", "r4"]);
});

test("switching our side switches which items are ours to answer", () => {
  const data = sampleCase("PLAINTIFF");
  assert.deepEqual(R.entries(data, "interrogatories").map(e => e.id), ["i1"]);
  assert.deepEqual(R.entries(data, "documentRequests").map(e => e.id), ["r1"]);
  assert.deepEqual(R.entries(data, "admissions").map(e => e.text), ["Admit that on or about Apr 6, 2026, Defendant knocked at the door."]);
});

test("requests for admission come from their timeline items, skip events with no text, and read as 'Admit that'", () => {
  const data = sampleCase("DEFENDANT");
  const rfa = R.entries(data, "admissions");
  assert.deepEqual(rfa.map(e => e.number), [1, 2, 3, 4]);
  assert.equal(rfa[0].text, "Admit that on or about Apr 5, 2026, The straw house had no permit.");
  assert.equal(rfa[0].status, "Denied");
  assert.equal(rfa[0].response, "No permit is required.");
  // The empty event at timeline index 2 is skipped, so the next one is request 2 but still index 3
  assert.deepEqual(rfa.map(e => e.index), [1, 3, 4, 5]);
});

test("a case with none of their items gives no entries, and a bare string in the timeline is ours", () => {
  const data = { partyRole: "PLAINTIFF", interrogatories: [{ text: "Ours", servedBy: "PLAINTIFF" }], timeline: ["A bare string"] };
  assert.deepEqual(R.entries(data, "interrogatories"), []);
  assert.deepEqual(R.entries(data, "admissions"), []);
  assert.deepEqual(R.entries({}, "documentRequests"), []);
  assert.throws(() => R.entries(data, "counts"), /Unknown kind/);
});

test("the demo cases where the other side served discovery have items to respond to", () => {
  for (const [key, demo] of Object.entries(DEMO_CASES)) {
    if (demo.data.matterType) continue;   // a records matter (the farm): no other side, nothing served
    const data = clone(demo.data);
    const theirs = P.theirSide(data.partyRole);
    for (const kind of R.KIND_NAMES) {
      const list = R.entries(data, kind);
      assert.ok(list.length > 0, `${key} has no ${kind} to respond to`);
      for (const entry of list) assert.equal(P.sideOf(data[R.KINDS[kind].listKey][entry.index], data.partyRole), theirs);
    }
    assert.ok(R.entries(data, "interrogatories").every(e => e.servedOn === "2026-10-14"), `${key} dates are missing`);
  }
});

// --- What still needs a response -----------------------------------------------------------------

test("items still need a response when pending, or when an answer or objection has no text", () => {
  const data = sampleCase("DEFENDANT");
  assert.deepEqual(R.unanswered(data, "interrogatories").map(e => e.id), ["i2"]);
  // Produced alone is a complete response; an objection with no grounds is not
  assert.deepEqual(R.unanswered(data, "documentRequests").map(e => e.id), ["r4"]);
  // Admitted and denied stand alone; a pending item and a bare objection do not
  assert.deepEqual(R.unanswered(data, "admissions").map(e => e.number), [2, 4]);
});

test("a discovery item with a response but the status left on Pending counts as responded", () => {
  const data = { partyRole: "DEFENDANT", interrogatories: [{ text: "Q", servedBy: "PLAINTIFF", status: "Pending", response: "Done." }] };
  const [entry] = R.entries(data, "interrogatories");
  assert.equal(entry.status, "Answered");
  assert.equal(entry.needsResponse, false);
});

// --- Document bodies -------------------------------------------------------------------------------

test("answers to interrogatories restate each question, then the answer or the objection", () => {
  const html = R.itemsHtml("interrogatories", R.entries(sampleCase(), "interrogatories"));
  const body = text(html);
  assert.match(body, /INTERROGATORY NO\. 1: Identify each person who built the house\./);
  assert.match(body, /INTERROGATORY NO\. 2: State what you did after the house fell\. ANSWER: I called the sheriff\./);
  assert.match(body, /INTERROGATORY NO\. 3: Describe every inspection\. OBJECTION: Overbroad and unduly burdensome\./);
  // The unanswered one prints blank lines to write on
  assert.match(html, /ANSWER:<\/strong> <br>_{20,}<br>_{20,}/);
});

test("responses to requests for production show produced, exhibit references and objections", () => {
  const list = R.entries(sampleCase(), "documentRequests");
  const body = text(R.itemsHtml("documentRequests", list));
  assert.match(body, /REQUEST NO\. 1: All receipts for the straw\. RESPONSE: See \(Exhibit 2, Pg 1\)\./);
  assert.match(body, /REQUEST NO\. 2: All messages about the family\. RESPONSE: Responsive documents are produced with this response\./);
  assert.match(body, /REQUEST NO\. 3: All weather records\. RESPONSE: _{20}/);

  const objection = R.responseParts("documentRequests", { status: "Objection", response: "Overbroad." });
  assert.equal(objection.label, "OBJECTION:");
  const none = R.responseParts("documentRequests", { status: "Produced", response: "No such documents are in Defendant’s possession." });
  assert.match(none.html, /No such documents/);
});

test("responses to requests for admission say admitted, denied or objection, with the explanation", () => {
  const body = text(R.itemsHtml("admissions", R.entries(sampleCase(), "admissions")));
  assert.match(body, /REQUEST NO\. 1: Admit that on or about Apr 5, 2026, The straw house had no permit\. DENIED\. No permit is required\./);
  assert.match(body, /REQUEST NO\. 2: Admit that on or about Apr 6, 2026, Penelope was inside\. \(Exhibit 1, Pg 1\)/);
  assert.match(body, /REQUEST NO\. 3: Admit that on or about Apr 7, 2026, Defendant blew the house down\. ADMITTED\./);
  assert.match(body, /REQUEST NO\. 4: .* OBJECTION\. _{20}/);
  assert.match(R.itemsHtml("admissions", [{ number: 1, text: "Admit that x.", status: "Pending", response: "" }]), /RESPONSE:<\/strong> <br>_{20,}<br>_{20,}<br>_{20,}/);
  // Only their requests appear, never ours
  assert.doesNotMatch(body, /knocked at the door/);
});

test("request and response text is escaped and keeps line breaks", () => {
  const entry = { number: 1, text: "Is <b>this</b> true?", response: "Yes & no\nSecond line", status: "Answered", needsResponse: false };
  const html = R.itemsHtml("interrogatories", [entry]);
  assert.match(html, /Is &lt;b&gt;this&lt;\/b&gt; true\?/);
  assert.match(html, /Yes &amp; no<br>Second line/);
  assert.doesNotMatch(html, /<b>this/);
});

test("the document is black on white with no gray text for the responses", () => {
  const html = R.itemsHtml("interrogatories", R.entries(sampleCase(), "interrogatories")) + R.verification(makeCtx());
  assert.doesNotMatch(html, /#555|#666|#888|color:\s*gr[ae]y/i);
});

test("titles and preambles name the right parties and rule for each kind", () => {
  const ctx = makeCtx();
  assert.equal(R.documentTitle(ctx, "interrogatories"), "DEFENDANT'S ANSWERS TO PLAINTIFF'S FIRST SET OF INTERROGATORIES");
  assert.equal(R.documentTitle(ctx, "documentRequests"), "DEFENDANT'S RESPONSES TO PLAINTIFF'S FIRST REQUEST FOR PRODUCTION OF DOCUMENTS");
  assert.equal(R.documentTitle(ctx, "admissions"), "DEFENDANT'S RESPONSES TO PLAINTIFF'S FIRST SET OF REQUESTS FOR ADMISSION");
  assert.throws(() => R.documentTitle(ctx, "nonsense"), /Unknown kind/);

  const list = R.entries(sampleCase(), "interrogatories");
  assert.match(text(R.preamble(ctx, "interrogatories", list, { appearance: "Defendant, Pro Se," })), /COMES NOW Defendant, Pro Se, pursuant to O\.C\.G\.A\. § 9-11-33, and answers Plaintiff’s First Set of Interrogatories, as follows:/);
  assert.match(text(R.preamble(ctx, "documentRequests", [], {})), /§ 9-11-34, and responds to Plaintiff’s First Request for Production of Documents/);
  assert.match(text(R.preamble(ctx, "admissions", [], {})), /§ 9-11-36, and responds to Plaintiff’s First Set of Requests for Admission/);
});

test("the preamble says when the requests were served only if every item has the same date", () => {
  const ctx = makeCtx();
  assert.equal(R.servedPhrase([{ servedOn: "2026-10-14" }, { servedOn: "2026-10-14" }]), ", served on Oct 14, 2026");
  assert.equal(R.servedPhrase([{ servedOn: "2026-10-14" }, { servedOn: "" }]), "");
  assert.equal(R.servedPhrase([{ servedOn: "2026-10-14" }, { servedOn: "2026-10-15" }]), "");
  assert.equal(R.servedPhrase([]), "");
  assert.match(text(R.preamble(ctx, "admissions", [{ servedOn: "2026-10-14" }])), /served on Oct 14, 2026/);
});

test("answers to interrogatories come with a verification the party swears to before a notary", () => {
  const body = text(R.verification(makeCtx(), { header: "<div>HEADER</div>", caption: "<div>CAPTION</div>" }));
  assert.match(body, /HEADER CAPTION VERIFICATION/);
  assert.match(body, /Ulric Wolfe ?, who, being first duly sworn/);
  assert.match(body, /he\/she is the Defendant/);
  assert.match(body, /foregoing answers to interrogatories are true and correct/);
  assert.match(body, /NOTARY PUBLIC/);
  assert.match(R.verification(makeCtx()), /page-break-before: always/);
});

// --- Dates and deadlines ---------------------------------------------------------------------------

test("dates are read only as real calendar days in YYYY-MM-DD", () => {
  assert.equal(R.parseDate("2026-10-14"), "2026-10-14");
  assert.equal(R.parseDate(" 2026-10-14 "), "2026-10-14");
  for (const bad of ["", null, undefined, "Oct 14, 2026", "2026-13-01", "2026-02-30", "10/14/2026", "2026-1-4"]) assert.equal(R.parseDate(bad), "", String(bad));
  assert.equal(R.formatDate("2026-10-04"), "Oct 4, 2026");
  assert.equal(R.formatDate("nonsense"), "");
});

test("the due date is 30 days after service by default and follows the response-days setting", () => {
  assert.equal(R.responseDays({}), 30);
  assert.equal(R.responseDays({ responseDays: 45 }), 45);
  assert.equal(R.responseDays({ responseDays: "bogus" }), 30);
  assert.equal(R.dueDate("2026-10-14", 30), "2026-11-13");
  // Nov 28, 2026 is a Saturday: due the next court day, Monday Nov 30
  assert.equal(R.dueDate("2026-10-14", 45), "2026-11-30");
  assert.equal(R.dueDate("2026-12-15", 30), "2027-01-14");
  assert.equal(R.dueDate("2024-01-31", 30), "2024-03-01");
  assert.equal(R.dueDate("", 30), "");
});

test("a due date on a weekend or court holiday moves to the next court day, and the text says why", () => {
  // April 25, 2026 + 30 days = May 25, 2026, Memorial Day
  assert.deepEqual(R.dueDateInfo("2026-04-25", 30), { date: "2026-05-26", counted: "2026-05-25", rolled: true, reason: "Memorial Day" });
  assert.deepEqual(R.dueDateInfo("2026-10-14", 30), { date: "2026-11-13", counted: "2026-11-13", rolled: false, reason: "" });
  assert.equal(R.dueDateInfo("", 30), null);
  const info = R.deadline({ servedOn: "2026-10-14", days: 45, today: "2026-11-01" });
  assert.equal(info.due, "2026-11-30");
  assert.equal(info.movedFrom, "2026-11-28");
  assert.match(R.deadlineText(info), /Response due .*Nov.*30, 2026 \(moved from .*Nov.*28, 2026, a Saturday\), in 29 days\./);
});

test("a deadline is upcoming, due today, overdue, done or unknown", () => {
  const base = { servedOn: "2026-10-14", days: 30 };
  assert.deepEqual(R.deadline({ ...base, today: "2026-11-04" }), { servedOn: "2026-10-14", due: "2026-11-13", daysLeft: 9, state: "upcoming" });
  assert.equal(R.deadline({ ...base, today: "2026-11-13" }).state, "today");
  assert.equal(R.deadline({ ...base, today: "2026-11-20" }).state, "overdue");
  assert.equal(R.deadline({ ...base, today: "2026-11-20" }).daysLeft, -7);
  assert.equal(R.deadline({ ...base, today: "2026-11-20", responded: true }).state, "done");
  assert.equal(R.deadline({ servedOn: "", days: 30, today: "2026-11-20" }).state, "unknown");
});

test("the deadline reads as one plain sentence", () => {
  const line = (today, extra = {}) => R.deadlineText(R.deadline({ servedOn: "2026-10-14", days: 30, today, ...extra }));
  assert.equal(line("2026-11-04"), "Served Oct 14, 2026. Response due Nov 13, 2026, in 9 days.");
  assert.equal(line("2026-11-12"), "Served Oct 14, 2026. Response due Nov 13, 2026, in 1 day.");
  assert.equal(line("2026-11-13"), "Served Oct 14, 2026. Response due Nov 13, 2026, which is today.");
  assert.equal(line("2026-11-14"), "Served Oct 14, 2026. Response due Nov 13, 2026, 1 day ago.");
  assert.equal(line("2026-11-30"), "Served Oct 14, 2026. Response due Nov 13, 2026, 17 days ago.");
  assert.equal(line("2026-11-30", { responded: true }), "Served Oct 14, 2026. Response due Nov 13, 2026.");
  assert.equal(R.deadlineText(R.deadline({ servedOn: "", days: 30 })), "Date served not entered.");
});

test("todayIso uses the local calendar day", () => {
  assert.equal(R.todayIso(new Date(2026, 10, 4, 23, 59)), "2026-11-04");
  assert.equal(R.todayIso(new Date(2026, 0, 5, 0, 1)), "2026-01-05");
});

// --- Counts ------------------------------------------------------------------------------------------

test("the answer pleading responds only to the plaintiff's counts, never to a counterclaim", () => {
  const counts = [
    { title: "Trespass", servedBy: "PLAINTIFF" },
    { title: "Counterclaim: Abuse of Process", servedBy: "DEFENDANT" },
    { title: "Old count with no side" },
    null
  ];
  assert.deepEqual(P.complaintCounts(counts).map(c => c.title), ["Trespass", "Old count with no side"]);
  assert.deepEqual(P.complaintCounts(undefined), []);
});

test("a response that starts with the word the label already says does not repeat it", () => {
  const entry = (status, response) => ({ number: 1, text: "Admit that x.", status, response, needsResponse: false });
  const html = (kind, e) => text(R.itemsHtml(kind, [e]));
  assert.match(html("admissions", entry("Denied", "Denied. I was there under an hour.")), /DENIED\. I was there under an hour\./);
  assert.doesNotMatch(html("admissions", entry("Denied", "Denied. I was there under an hour.")), /DENIED\. Denied/);
  assert.match(html("admissions", entry("Admitted", "Admitted")), /ADMITTED\.\s*$/);
  assert.match(html("interrogatories", entry("Objection", "Objection: overbroad.")), /OBJECTION: overbroad\./);
  assert.doesNotMatch(html("interrogatories", entry("Objection", "Objection: overbroad.")), /OBJECTION: Objection/);
  // A sentence that only begins with the word is left alone
  assert.match(html("admissions", entry("Admitted", "Admitted in Defendant’s Answer, para. 3.")), /ADMITTED\. Admitted in Defendant’s Answer/);
});

test("requests keep the number they were served with; unnumbered ones follow the one before (#112)", () => {
  const R = require("../modules/discovery-response");
  const theirs = (text, number) => ({ text, servedBy: "DEFENDANT", status: "Pending", response: "", ...(number ? { number } : {}) });
  const data = { partyRole: "PLAINTIFF", documentRequests: [
    theirs("Produce the lease.", 1),
    theirs("Produce the invoices.", 3),        // No. 2 was missed at ingest
    theirs("Produce the photos."),             // typed in by hand: follows No. 3
    { text: "Our own request", servedBy: "PLAINTIFF" },
    theirs("Produce the emails.", 3)           // a second No. 3
  ] };
  assert.deepEqual(R.entries(data, "documentRequests").map(e => e.number), [1, 3, 4, 3]);
  assert.deepEqual(R.servedNumbers(data.documentRequests, "PLAINTIFF"), [1, 3, 4, 1, 3]);
  assert.deepEqual(R.numberingProblems(data, "documentRequests"), { ours: { duplicates: [], gaps: [] }, theirs: { duplicates: [3], gaps: [2] } });
  assert.equal(R.storedNumber({ number: "7" }), 7);
  assert.equal(R.storedNumber({ number: 0 }), 0);
  // An old case with no stored numbers numbers by position, as before
  const old = { partyRole: "PLAINTIFF", interrogatories: [theirs("A?"), theirs("B?")] };
  assert.deepEqual(R.entries(old, "interrogatories").map(e => e.number), [1, 2]);
});

test("an extension replaces the counted due day (#122)", () => {
  const R = require("../modules/discovery-response");
  const info = R.deadline({ servedOn: "2026-03-02", days: 30, today: "2026-03-10", extendedTo: "2026-04-18" });
  assert.equal(info.due, "2026-04-20");          // Apr 18 2026 is a Saturday
  assert.equal(info.extended, true);
  assert.match(R.deadlineText(info), /Response due Apr 20, 2026 \(extended\) \(moved from Apr 18, 2026, a Saturday\)/);
});
